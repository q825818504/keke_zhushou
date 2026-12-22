"""NTE-specific protocol and field mapping; replaceable compatibility adapter."""
from pathlib import Path
from datetime import datetime, timezone
import ctypes
import hashlib
import json
import os
import subprocess
import time
import diagnostics
from . import Observation, SessionChanged
from ..core import Core, CoreRpcError
from ..catalog import display_names
from ..snapshot import DOMAINS, read_snapshot
from ..contract import CONTRACT_VERSION, validate_domain

def capture_pid():
    if os.name != 'nt':
        raise RuntimeError('游戏同步仅支持Windows桌面版')
    script = "@(Get-Process HTGame -ErrorAction SilentlyContinue | ForEach-Object { $created=$null; try{$created=$_.StartTime.ToFileTime()}catch{}; @{pid=$_.Id;created=$created} }) | ConvertTo-Json -Compress"
    environment=dict(os.environ);environment.pop('PSModulePath',None)
    result = subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',"[Console]::OutputEncoding=[Text.UTF8Encoding]::new(); "+script],
        env=environment,capture_output=True, encoding='utf-8', timeout=5, creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode:
        diagnostics.event('原生端点进程查询失败',exit_code=result.returncode,stderr=(result.stderr or '')[-800:])
        raise RuntimeError('无法核对游戏进程')
    values = json.loads(result.stdout or '[]')
    if isinstance(values,dict):
        values = [values]
    if len(values)!=1:
        diagnostics.event('原生端点进程数量不符合要求',process_count=len(values),processes=[{'pid':row.get('pid'),'created':row.get('created')} for row in values])
        raise RuntimeError('请登录游戏并只保留一个游戏进程')
    value = values[0]
    if value.get('created') is None:
        diagnostics.event('原生端点进程启动时间读取失败',pid=value.get('pid'))
        raise RuntimeError('无法读取游戏进程启动时间，详细信息已记录到诊断日志')
    kernel = ctypes.WinDLL('kernel32',use_last_error=True)
    kernel.WaitNamedPipeW.argtypes = [ctypes.c_wchar_p,ctypes.c_uint32]
    kernel.WaitNamedPipeW.restype = ctypes.c_int
    pipe = chr(92)*2 + '.' + chr(92) + 'pipe' + chr(92) + 'nte.capture.v1.' + str(value['pid']) + '.' + str(value['created'])
    waiting=bool(kernel.WaitNamedPipeW(pipe,1));winerror=0 if waiting else ctypes.get_last_error()
    diagnostics.event('原生端点等待检查',pid=value['pid'],created=value['created'],pipe=pipe,wait_succeeded=waiting,winerror=winerror)
    if not waiting and winerror not in (5,121,231):
        raise RuntimeError(f'当前游戏的原生组件端点未就绪（WaitNamedPipe WinError {winerror}）。请查看诊断日志并核对组件部署')
    return value['pid']


def merge_profiles(previous, observations, timestamp):
    """Accumulated observed fields; raw pages remain separate and unchanged."""
    merged = {row['character_id']:json.loads(json.dumps(row)) for row in previous}
    for row in observations:
        target = merged.setdefault(row['character_id'], {'character_id':row['character_id'], '_field_observed_at':{}})
        for field, value in row.items():
            if field == 'character_id' or (value is None and not (field == 'fork_id' and row.get('fork_observed') is True)):
                continue
            if field.startswith('fork_') and row.get('fork_observed') is not True:
                continue
            if field in ('selected_awaken_effect_ids','awakening_selection_initialized') and row.get('awakening_selection_initialized') is not True:
                continue
            if field == 'skill_levels' and isinstance(value,dict):
                value = {**target.get(field,{}), **{k:v for k,v in value.items() if v is not None}}
            target[field] = value
            target.setdefault('_field_observed_at',{})[field] = timestamp
    return [merged[key] for key in sorted(merged)]


def core_digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest()


def normalize_attributes(values):
    if not isinstance(values,list):
        return None
    return [{'id':row.get('property_id'),'name':row.get('names',{}).get('zh_cn'),
             'value':row.get('value'),'is_percent':row.get('percent')} for row in values]


def normalize_snapshot(kind, raw):
    header=raw.get('header',{})
    source={'adapter':'nte-native-v1','session':header.get('providerId'),
            'snapshot':header.get('snapshotId'),'revision':header.get('revision')}
    coverage={'scope':header.get('collectionScope',header.get('domain',kind)),
              'collection_complete':header.get('collectionComplete',header.get('enumerationComplete')),
              'account_complete': True if header.get('complete') is True else None}
    rows=raw.get('observed_profiles',raw.get('rows',[])) if kind=='characters' else raw.get('rows',[])
    names=raw.get('display_names',{})
    records=[]
    for row in rows:
        if kind=='equipment':
            identity=row.get('uid',{})
            if type(identity.get('slot')) is not int or type(identity.get('serial')) is not int:
                raise ValueError('旧装备记录缺少有效实例ID')
            record={'instance_id':f"nte-equipment:{identity['slot']}:{identity['serial']}",
                'definition_id':str(row['item_id']) if row.get('item_id') is not None else None,
                'category':{'module':'drive','core':'tape'}.get(row.get('kind'),'other'),
                'name':row.get('names',{}).get('zh_cn') or names.get(str(row.get('item_id'))) or row.get('name'),
                'shape':row.get('geometry'),'cell_count':row.get('grid'),'level':row.get('level'),
                'max_level':row.get('max_level'),'rarity':row.get('quality'),'set_id':row.get('suit_id'),
                'is_equipped':row.get('equipped'),'is_locked':row.get('locked'),'is_discarded':row.get('discarded'),
                'equipped_character_id':str(row['equipped_character_id']) if row.get('equipped_character_id') else None,
                'placement':row.get('equipped_placement'), 'main_attributes':normalize_attributes(row.get('main_stats')),
                'sub_attributes':normalize_attributes(row.get('sub_stats'))}
        elif kind=='characters':
            record={'character_id':str(row['character_id']),'name':names.get(str(row['character_id'])),
                'level':row.get('character_level'),'breakthrough':row.get('breakthrough_stage'),
                'awakening':row.get('awakening_level'),'awakening_selection_known':row.get('awakening_selection_initialized'),
                'selected_awakening_effects':row.get('selected_awaken_effect_ids'),
                'skills':row.get('skill_levels'),'arc_drive_known':row.get('fork_observed'),
                'arc_drive':{'definition_id':row.get('fork_id'),'level':row.get('fork_level'),
                    'breakthrough':row.get('fork_breakthrough_stage'),'refinement':row.get('fork_refinement_level')},
                'field_observed_at':row.get('_field_observed_at',{})}
        else:
            record={'name':row.get('displayName'),'definition_id':row.get('ItemID'),
                    'quantity':row.get('Amount'),'data':row}
        records.append(record)
    value={'contract_version':CONTRACT_VERSION,'source':source,'coverage':coverage,
           'saved_at':raw.get('saved_at'),'records':records}
    return validate_domain(kind,value)


def recover_profile(snapshot, character_id):
    """Use only an unambiguous permanent card when Core omits a known character."""
    if snapshot['header'].get('collectionScope') != 'CARD_not_temporary_excludes_FINAL_TOWER_CHARACTER_and_trial':
        return False
    if any(row.get('character_id') == character_id for row in snapshot['rows']):
        return False
    matches = [
        row for page in snapshot['pages'] for row in (page.get('rawRecords') or [])
        if isinstance(row, dict) and str(row.get('ItemID')) == str(character_id)
    ]
    if len(matches) != 1:
        return False
    row = matches[0]
    if (row.get('kind') != 'HTCharacterItem' or row.get('ownership') != 'permanent_CARD_member'
            or row.get('bIsTemporary') is not False
            or row.get('duplicateObjectObserved') is not False or row.get('duplicateUidObserved') is not False):
        return False
    profile = {'character_id': character_id}
    for source, target, low, high in (
        ('CharacterLevel', 'character_level', 1, 80),
        ('BreakthroughLevel', 'breakthrough_stage', 0, 6),
        ('AwakenLevel', 'awakening_level', 0, 6),
    ):
        value = row.get(source)
        if type(value) is int and low <= value <= high:
            profile[target] = value
    snapshot['rows'].append(profile)
    return True


class NteAdapter:
    adapter_id='nte-native-v1'
    domains=tuple(DOMAINS)

    def __init__(self,core_factory=Core,pid_reader=capture_pid):
        self.factory=core_factory
        self.pid_reader=pid_reader
        self.core=None
        self.provider=None
        self.expected_core_version=None

    def prepare(self,folder):
        selected = Path(folder).expanduser().resolve()
        root = selected
        if not (root/'component-bundle.json').is_file() and (root/'_internal/component-bundle.json').is_file():
            root = (root/'_internal').resolve()
        manifest_file = root/'third_party/native-capture/component-bundle.json'
        if not manifest_file.is_file():
            manifest_file = root/'component-bundle.json'
        if not manifest_file.is_file():
            raise ValueError('内置原生组件清单缺失，请重新准备完整组件包')
        manifest = json.loads(manifest_file.read_text(encoding='utf-8'))
        core_relative = manifest.get('roles',{}).get('core')
        if core_relative not in ('third_party/native-capture/core/nte-core.exe', 'nte-core.exe'):
            raise ValueError('组件目录布局不兼容')
        executable = (root/core_relative).resolve()
        if not executable.is_relative_to(root) or not executable.is_file():
            raise ValueError('目录缺少原生nte-core.exe')
        # User-selected component has to match the public pinned build, not just its local manifest.
        expected = json.loads((Path(__file__).parents[1]/'component-identity.json').read_text(encoding='utf-8'))
        actual_core_hash=core_digest(executable)
        if actual_core_hash!=expected['core_sha256']:
            diagnostics.event('原生Core文件校验失败',path=str(executable),expected_sha256=expected['core_sha256'],actual_sha256=actual_core_hash)
            raise ValueError(f"Core 校验失败，请使用已适配的 {expected['core_version']} 版组件。")
        self.expected_core_version=expected['core_version']
        self.root=root
        self.executable=executable
        diagnostics.event('原生Core文件校验通过',path=str(executable),sha256=actual_core_hash)

    def open(self,check):
        check()
        self.pid=self.pid_reader()
        diagnostics.event('原生Core连接开始',pid=self.pid,core_path=str(self.executable))
        try:
            core=self.factory(self.executable,self.pid,self.root/'data')
            if self.expected_core_version and core.hello.get('core_version') != self.expected_core_version:
                core.close()
                raise ValueError(f'原生 Core 握手版本与已校验的 {self.expected_core_version} 版组件不一致。')
            self.core=core
        except Exception as error:
            diagnostics.event('原生Core握手失败',pid=self.pid,error_type=type(error).__name__,error=str(error)[:1200],
                stderr_tail=' / '.join(getattr(getattr(error,'__cause__',None),'stderr_tail',[]) or []))
            raise
        diagnostics.event('原生Core握手成功',pid=self.pid,core_version=self.core.hello.get('core_version'),
            protocol_version=self.core.hello.get('protocol_version'),
            capabilities=self.core.hello.get('capabilities',[]))
        check()

    def read_for_sync(self, kind, check, previous, wait):
        """Retry only user-initiated reads. Equipment operations have their own deadlines."""
        for attempt in range(2):
            try:
                return self.read(kind, check, previous)
            except CoreRpcError as error:
                if error.code != -32001 or str(error) != 'not_ready':
                    raise
                if attempt == 0:
                    wait(.6)
                    continue
                reason = self._not_ready_reason(kind, check)
                diagnostics.event('原生快照重试后仍未就绪', domain=kind, reason=reason)
                if reason == 'object_domain_not_ready':
                    raise ValueError('采集组件未能获取游戏对象（object_domain_not_ready）。若角色已可自由活动，可先用截图识别装备。') from error
                raise ValueError('游戏数据尚未就绪（not_ready）。请等场景加载完成后重试。') from error

    def _not_ready_reason(self, kind, check):
        # Do not log raw status. It can contain character references.
        try:
            status = self.core.call('native.snapshot.status', {}, check, timeout=1)
            rows = [row for row in status.get('domains', []) if isinstance(row, dict)
                    and row.get('domain') == DOMAINS[kind][0]]
        except Exception as error:
            check()
            diagnostics.event('快照状态查询失败', domain=kind, error_type=type(error).__name__)
            return 'not_ready'
        if (len(rows) == 1 and rows[0].get('state') == 'not_ready'
                and isinstance(rows[0].get('missing'), list)
                and 'object_domain_not_ready' in rows[0]['missing']):
            return 'object_domain_not_ready'
        return 'not_ready'

    def read(self,kind,check,previous=None):
        started=time.perf_counter()
        try:snapshot=read_snapshot(self.core,kind,check)
        except Exception as error:
            diagnostics.event('原生快照读取失败',pid=self.pid,domain=kind,error_type=type(error).__name__,error=str(error)[:1200],
                rpc_code=getattr(error,'code',None),domain_code=getattr(error,'domain_code',None),elapsed_ms=round((time.perf_counter()-started)*1000))
            raise
        provider=snapshot['header']['providerId']
        if self.provider is not None and provider!=self.provider:
            raise SessionChanged('游戏会话已变化，停止本次同步')
        self.provider=provider
        # This is only a process identity check; the UID reader is invoked by
        # the inventory service when it is available.
        current_pid=self.pid_reader()
        if current_pid!=self.pid:
            diagnostics.event('原生读取期间游戏进程变化',expected_pid=self.pid,actual_pid=current_pid,domain=kind)
            raise SessionChanged('游戏进程已变化，停止读取')
        snapshot['saved_at']=datetime.now(timezone.utc).isoformat()
        snapshot['core_version']=self.core.hello.get('core_version')
        if kind == 'characters':
            # Core 0.4.8 ships a November catalog without the two 1.6 characters.
            for character_id in (1090, 1078, 1044):
                recover_profile(snapshot, character_id)
        snapshot['display_names']=display_names(self.root,kind,snapshot['rows'])
        if kind=='characters':
            snapshot['observed_profiles']=merge_profiles((previous or {}).get('observed_profiles',[]),snapshot['rows'],snapshot['saved_at'])
        diagnostics.event('原生快照读取成功',pid=self.pid,domain=kind,row_count=len(snapshot.get('rows',[])),
            revision=snapshot.get('header',{}).get('revision'),collection_complete=snapshot.get('header',{}).get('collectionComplete'),
            elapsed_ms=round((time.perf_counter()-started)*1000))
        return Observation(normalize_snapshot(kind,snapshot),snapshot)

    def abort(self):
        if self.core:
            self.core.close()

    def close(self):
        if not self.core:
            return
        core=self.core
        for domain in ('inventory','character','team','environment'):
            if f'{domain}.snapshot.v1' in core.hello.get('capabilities',[]):
                try:core.call('native.snapshot.disable',{'domain':domain},timeout=1.5)
                except Exception:pass
        if 'inventory.all_items.v1' in core.hello.get('capabilities',[]):
            try:core.call('native.snapshot.disable',{'domain':'inventory','scope':'all_items'},timeout=1.5)
            except Exception:pass
        core.close()
        self.core=None
