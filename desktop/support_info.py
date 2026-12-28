"""Positive-list diagnostic fields for both interactive exporters."""
import ctypes
import json
import os
from pathlib import Path
import platform
import re
import shutil
import sys
import hashlib
from collections import Counter,deque

import diagnostics

LABELS=('进程启动','正式程序版本','主界面正常退出','助手未处理异常','后台线程未处理异常','本地功能请求失败',
        '界面错误','诊断操作失败','新手引导确认未保存','识别扫描请求失败','原生组件操作开始',
        '原生组件操作完成','原生读取、装备或组件操作失败','原生环境检测','部署前运行库检查失败',
        '采集组件输出流关闭','采集组件异常退出','原生读取开始','原生类别读取失败','原生读取任务结束异常',
        '原生读取结束','截图识别失败','OCR工作线程失败','截图采集停止或失败','扫描批次失败',
        '启动检查或更新失败','获取安装信息失败','安装任务失败','安装完成操作失败','安装器失败',
        'OCR单图完成','原生端点进程查询失败','原生端点进程数量不符合要求','原生端点进程启动时间读取失败',
        '原生端点等待检查','原生Core文件校验失败','原生Core文件校验通过','原生Core连接开始',
        '原生Core握手失败','原生Core握手成功','原生快照重试后仍未就绪','快照状态查询失败',
        '原生快照读取失败','原生读取期间游戏进程变化','原生快照读取成功','UID发布记录校验通过',
        '上次主界面未正常退出','功能请求','云端更新说明获取未完成','清理旧程序版本')
ENTRY=re.compile(r'^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d,\d{3}) (INFO|ERROR|WARNING|CRITICAL) .{1,96}? ('+
                 '|'.join(map(re.escape,LABELS))+r')')
ERROR=re.compile(r'\b(RuntimeError|OSError|ValueError|TypeError|TimeoutError|KeyError|PermissionError|'
                 r'FileNotFoundError|ConnectionError|HTTPError|SSLError|ImportError|AttributeError|'
                 r'ModuleNotFoundError|MemoryError|UnicodeDecodeError|JSONDecodeError|ReferenceError|SyntaxError)\b')
CODES=re.compile(r'\b(?:WinError |Errno |HTTP |0x)[0-9a-fA-F]{1,8}\b',re.I)
VERSION=re.compile(r'\d{1,5}(?:\.\d{1,6}){1,4}')
FILES=('runtime.py','installer_entry.py','components.py','service.py','nte.py','update_protocol.py',
       'update_network.py','update_client.py','engine.py','user_entry.py','snapshot.py',
       'release_lifecycle.py','core.py','diagnostics.py','startup_evidence.py','launch_report.py',
       'user_chrome.js','app.js','vision_scan.js','inventory_sync.js','role_build.js')


def log_summary():
    output={}
    for p in sorted(diagnostics.ROOT.glob('*.log*')):
        if not diagnostics.LOG_NAME.fullmatch(p.name) or p.is_symlink() or not p.is_file():continue
        counts=Counter()
        recent=deque(maxlen=300)
        faults=deque(maxlen=120)
        try:
            lines=diagnostics._read_log(p).splitlines()
        except OSError:
            output[p.name]={'status':'unreadable'}
            continue
        when=None
        for line in lines:
            match=ENTRY.match(line)
            if match:
                when,level,label=match.groups()
                counts[label]+=1
                record={'time':when,'level':level,'event':label}
                payload=line.partition(' {')[2]
                if payload:
                    try:data=json.loads('{'+payload)
                    except (ValueError,RecursionError):data={}
                    if isinstance(data,dict):
                        for key in ('exit_code','winerror','elapsed_ms','issue_count','process_count','age_ms',
                                    'bundle_ready','deployment_ready','wait_succeeded','risk_mode_enabled'):
                            val=data.get(key)
                            if type(val) is bool or (type(val) is int and -2**31<=val<=2**32):record[key]=val
                        for key in ('version','core_version','python'):
                            val=data.get(key)
                            if isinstance(val,str) and VERSION.fullmatch(val):record[key]=val
                        for key in ('action','domain','mode'):
                            if data.get(key) in ('deploy','remove','check','characters','equipment','items','team',
                                                 'environment','user','installer','startup'):record[key]=data[key]
                        if label=='功能请求':
                            route=str(data.get('path','')).split('/')
                            if len(route)>=2 and route[1] in ('vision','inventory','release'):record['area']=route[1]
                recent.append(record)
                if level!='INFO':faults.append(record)
            err=ERROR.search(line)
            code=CODES.search(line)
            frame=re.search(r'File "[^"]{0,600}", line (\d{1,6})',line)
            if err or code or frame or line.startswith(('Fatal Python error','Windows fatal exception')):
                info={'time':when}
                if err:info['type']=err[0]
                if code:info['code']=code[0]
                if frame:
                    filename=next((f for f in FILES if f+'"' in frame[0]),None)
                    if filename:info.update(file=filename,line=int(frame[1]))
                if line.startswith(('Fatal Python error','Windows fatal exception')):info['fatal']=True
                if len(info)>1:faults.append(info)
        output[p.name]={'lines':len(lines),'counts':dict(counts),'recent':list(recent),'errors':list(faults)}
    return output


def environment(exe):
    import winreg
    def reg(hive,key,field):
        try:
            with winreg.OpenKey(hive,key) as k:return winreg.QueryValueEx(k,field)[0]
        except OSError:return None
    def memory():
        m=(ctypes.c_uint64*8)()
        m[0]=ctypes.sizeof(m)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):return None
        return {'total_mib':m[1]>>20,'available_mib':m[2]>>20,'commit_limit_mib':m[3]>>20,
                'commit_available_mib':m[4]>>20,'load_percent':m[0]>>32}
    def display():
        u=ctypes.windll.user32
        return {'width':u.GetSystemMetrics(0),'height':u.GetSystemMetrics(1),
                'monitors':u.GetSystemMetrics(80),'system_dpi':u.GetDpiForSystem()}
    def webview():
        sub=r'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
        for hive,prefix in [(winreg.HKEY_LOCAL_MACHINE,'SOFTWARE\\WOW6432Node\\'),(winreg.HKEY_CURRENT_USER,'SOFTWARE\\')]:
            val=reg(hive,prefix+sub,'pv')
            if val and VERSION.fullmatch(str(val)):return val
        return None
    result={'windows_build':sys.getwindowsversion().build,'logical_processors':os.cpu_count(),
            'architecture':platform.machine(),'python':platform.python_version()}
    cpu=reg(winreg.HKEY_LOCAL_MACHINE,r'HARDWARE\DESCRIPTION\System\CentralProcessor\0','ProcessorNameString')
    if isinstance(cpu,str) and re.fullmatch(r'[\w .()+®™@/-]{1,128}',cpu):result['cpu_model']=cpu.strip()
    for field in ('DisplayVersion','UBR','EditionID'):
        v=reg(winreg.HKEY_LOCAL_MACHINE,r'SOFTWARE\Microsoft\Windows NT\CurrentVersion',field)
        if v is not None and re.fullmatch(r'[\w.-]{1,30}',str(v)):result[field]=v
    for name,fn in [('memory',memory),('display',display),('webview2',webview),
                    ('system_free_gib',lambda:shutil.disk_usage(os.environ['SystemRoot']).free>>30),
                    ('game_free_gib',lambda:shutil.disk_usage(exe.parent).free>>30 if exe else None)]:
        try:result[name]=fn()
        except Exception:result[name]=None
    return result


def application(root,manifest,configuration,manager):
    info={'client_version':manifest.get('version'),'config_source':'cached' if configuration else 'bundled'}
    for name,path in [('public_revision',diagnostics.ROOT.parent/'updates/v2/public-config/current.json'),
                      ('program_revision',root/'release-notes.json')]:
        try:
            val=json.loads(path.read_bytes())['revision']
            if type(val) is int:info[name]=val
        except (OSError,ValueError,KeyError,TypeError):pass
    def verify(folder,files):
        result=Counter()
        for name,expected in files.items():
            try:
                p=folder/name
                if not p.resolve().is_relative_to(folder.resolve()) or not p.is_file():
                    result['missing']+=1
                    continue
                with p.open('rb') as f:value=hashlib.file_digest(f,'sha256').hexdigest()
                result['verified' if value==expected else 'mismatch']+=1
            except OSError:result['unreadable']+=1
        return dict(result)
    info['public_files']=verify(root,manifest.get('files',{}))
    if manager:
        info['native_files']=verify(manager.bundle,manager.identity['files'])
    bundle=Path(getattr(sys,'_MEIPASS',Path(__file__).resolve().parent))
    resources=bundle/'vision/resources'
    try:
        items=json.loads((resources/'resource-manifest.json').read_bytes())['files']
        info['ocr_files']=verify(resources,{item['path']:item['sha256'] for item in items})
    except (ValueError,OSError,TypeError,KeyError):info['ocr_files']=None
    return info
