"""Bounded local diagnostics; excludes inventory, screenshots and publishing secrets."""
from pathlib import Path
import atexit
import faulthandler
import json
import logging
from logging.handlers import RotatingFileHandler
import ntpath
import os
import platform
import re
import secrets
import subprocess
import sys
import threading
import traceback
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

ROOT=Path(os.environ.get('LOCALAPPDATA',Path.home()))/'KekeAssistant'/'logs'
LOGGER=logging.getLogger('keke')
_fault=None
_events=[]
_app_directories={}
_events_state='not_checked'
_lock=threading.Lock()
_session_started=False
MAX_RECORD=16000
MAX_LOG_BYTES=3*1024**2
LOG_NAME=re.compile(r'(?:user|installer|startup)(?:-fault(?:\.previous)?)?\.log(?:\.[1-4])?')

def redact(value):
    text=str(value)
    text=re.sub(r'(?i)\b(?:bearer|basic)[ \t]+[^\s,;"\x27]+','[凭据已隐藏]',text)
    text=re.sub(r'(?i)((?:authorization|access_token|gitee_token|token|password|secret)["\x27]?[ \t]*[:=][ \t]*)"(?:[^"\\\r\n]|\\.)*"',r'\1"[已隐藏]"',text)
    text=re.sub(r'(?i)(authorization|access_token|gitee_token|token|password|secret)([ \t"\x27:=]+)[^\s,;"\x27]+',r'\1\2[已隐藏]',text)
    text=re.sub(r'(?i)([A-Z]:[\\/]+Users[\\/]+)[^\\/\r\n"\x27]+',r'\1[用户]',text)
    text=re.sub(r'(?i)(uid["\x27]?[ \t]*[:=]?[ \t]*["\x27]?)\d+',r'\1[已隐藏]',text)
    text=re.sub(r'(https?://[^\s?#"\x27]+)[?#][^\s"\x27]+',r'\1[参数已隐藏]',text)
    return text

class SafeFormatter(logging.Formatter):
    def format(self,record): return redact(super().format(record))[:MAX_RECORD]

def event(message,**fields):
    LOGGER.info('%s %s',message,json.dumps(fields,ensure_ascii=False,default=str))

def failure(message): LOGGER.error('%s\n%s',message,traceback.format_exc())

def initialize(mode='user'):
    global _fault
    if LOGGER.handlers:return
    ROOT.mkdir(parents=True,exist_ok=True)
    handler=RotatingFileHandler(ROOT/(mode+'.log'),maxBytes=2*1024**2,backupCount=4,encoding='utf-8')
    handler.setFormatter(SafeFormatter('%(asctime)s %(levelname)s %(threadName)s %(message)s'))
    LOGGER.addHandler(handler);LOGGER.setLevel(logging.INFO)
    path=ROOT/(mode+'-fault.log')
    if path.exists() and path.stat().st_size>2*1024**2:
        path.replace(path.with_suffix('.previous.log'))
    _fault=path.open('a',encoding='utf-8')
    faulthandler.enable(_fault,all_threads=True)
    def thread_error(args):
        LOGGER.error('后台线程未处理异常\n%s',''.join(traceback.format_exception(args.exc_type,args.exc_value,args.exc_traceback)))
    threading.excepthook=thread_error
    event('进程启动',mode=mode,pid=os.getpid(),system=platform.platform(),python=platform.python_version())
    threading.Thread(target=refresh_windows_events,name='diagnostics-system',daemon=True).start()

def begin_session():
    """Only the process holding the user's single-instance mutex owns this marker."""
    global _session_started
    if _session_started:return
    _session_started=True
    marker=ROOT/'session.json'
    if marker.exists():event('上次主界面未正常退出；请结合系统崩溃记录确认原因')
    identity=secrets.token_hex(8)
    marker.write_text(json.dumps({'pid':os.getpid(),'session':identity}),encoding='utf-8')
    def finished():
        try:
            if json.loads(marker.read_text())['session']==identity:marker.unlink()
        except (OSError,ValueError,KeyError):pass
        event('主界面正常退出')
    atexit.register(finished)

def _module_location(app_path, module_path):
    """Classify a Windows crash path without including the player's path in the ZIP."""
    if not ntpath.isabs(module_path):
        return 'unknown'
    directory=ntpath.normcase(ntpath.dirname(ntpath.normpath(module_path)))
    system=ntpath.normcase(os.environ.get('SystemRoot',r'C:\Windows'))
    if directory in (ntpath.join(system,'system32'),ntpath.join(system,'syswow64')):
        return 'system'
    if ntpath.isabs(app_path) and directory==ntpath.normcase(ntpath.dirname(ntpath.normpath(app_path))):
        return 'application'
    return 'other'


def _crash_row(timestamp, fields):
    app=fields.get('AppName','')
    if not re.fullmatch(r'(?i)(KekeAssistant(App)?|nte-core|HTGame)\.exe',app):
        return None
    row={'time':timestamp,'application':app,'module':ntpath.basename(fields.get('ModuleName','')) or '未知',
         'code':fields.get('ExceptionCode') or '未知'}
    for key, name in [('AppVersion','app_version'),('AppTimeStamp','app_timestamp'),
                      ('ModuleVersion','module_version'),('ModuleTimeStamp','module_timestamp'),
                      ('FaultingOffset','fault_offset'),('ProcessId','process_id')]:
        value=fields.get(key,'')
        if re.fullmatch(r'(?i)(?:0x)?[0-9a-f.]{2,32}',value):
            row[name]=value
    if fields.get('ModulePath') or fields.get('AppPath'):
        row['module_location']=_module_location(fields.get('AppPath',''),fields.get('ModulePath',''))
    # Event 1000 records the start as a hex FILETIME, even when 0x is absent.
    try:
        started=int(fields['ProcessCreationTime'],16)
        end=datetime.fromisoformat(timestamp.replace('Z','+00:00')).timestamp()
        elapsed_ms=round((end-(started-116444736000000000)/10_000_000)*1000)
        if 0<=elapsed_ms<=7*86400*1000:
            row['process_age_ms']=elapsed_ms
    except (KeyError,ValueError,OverflowError,OSError):
        pass
    return row


def refresh_windows_events():
    global _events, _events_state, _app_directories
    if os.name!='nt':return []
    # Only confirmed Windows application crashes for our executable/core/game;
    # ordinary game exits are not reported as crashes. Never export raw WER dumps.
    try:
        query='*[System[(EventID=1000) and TimeCreated[timediff(@SystemTime)<=604800000]]]'
        reader=Path(os.environ.get('SystemRoot',r'C:\Windows'))/'System32'/'wevtutil.exe'
        result=subprocess.run([str(reader),'qe','Application','/q:'+query,'/f:xml','/c:400','/rd:true','/uni:true'],capture_output=True,timeout=15,creationflags=subprocess.CREATE_NO_WINDOW)
        if result.returncode:raise OSError('Windows 事件记录暂不可用')
        xml=result.stdout.decode('utf-16').strip()
        if not xml.startswith('<Events'):xml='<Events>'+xml+'</Events>'
        tree=ET.fromstring(xml);ns={'e':'http://schemas.microsoft.com/win/2004/08/events/event'}
        rows=[];directories={}
        for item in tree.findall('e:Event',ns):
            values=item.findall('e:EventData/e:Data',ns)
            fields={d.attrib.get('Name'):d.text or '' for d in values if d.attrib.get('Name')}
            # Older Win10 event-provider schema contains positional, unnamed Data.
            if not fields and len(values)>=7:
                keys=('AppName','AppVersion','AppTimeStamp','ModuleName','ModuleVersion',
                      'ModuleTimeStamp','ExceptionCode','FaultingOffset','ProcessId',
                      'ProcessCreationTime','AppPath','ModulePath')
                fields={key:element.text or '' for key,element in zip(keys,values)}
            when=item.find('e:System/e:TimeCreated',ns)
            if when is None:continue
            row=_crash_row(when.attrib.get('SystemTime',''),fields)
            if row:
                rows.append(row)
                app_path=fields.get('AppPath','')
                if ntpath.isabs(app_path):
                    directories[row['time']]=ntpath.normcase(ntpath.dirname(ntpath.normpath(app_path)))
        with _lock:
            _events=rows[:50]
            _app_directories=directories
            _events_state='ok'
        return _events
    except Exception:
        with _lock:_events_state='unavailable'
        failure('系统崩溃记录查询失败');return _events

def game_crashes(directory=None):
    """Keep path matching local. A missing path is explicitly inconclusive."""
    selected=ntpath.normcase(ntpath.normpath(str(directory))) if directory else None
    with _lock:
        result=[]
        for row in _events:
            if row['application'].lower()!='htgame.exe':continue
            folder=_app_directories.get(row['time'])
            if selected and folder and folder!=selected:continue
            result.append(dict(row, directory_match=True if selected and folder else None))
        return _events_state,result

def possible_host_crashes(directory):
    _,rows=game_crashes(directory)
    return [row for row in rows if row['module'].lower() in ('d3d12.dll','d3d12.dll_unloaded')
            and row.get('module_location') not in ('system','other')
            and row['code'].lower().removeprefix('0x')=='c0000005']

def _read_log(path):
    """Keep all rotated 2 MiB logs. For oversized fault logs keep complete recent lines."""
    with path.open('rb') as stream:
        size=stream.seek(0,os.SEEK_END)
        stream.seek(max(0,size-MAX_LOG_BYTES))
        data=stream.read(MAX_LOG_BYTES)
    if size>MAX_LOG_BYTES:
        data=data.partition(b'\n')[2]
        return '[日志超过 3 MiB，仅保留末尾完整行]\n'+data.decode('utf-8',errors='replace')
    return data.decode('utf-8',errors='replace')

def recent():
    lines=[]
    try:lines=_read_log(ROOT/'user.log').splitlines()[-100:]
    except OSError:pass
    with _lock:events,state=list(_events),_events_state
    hint='Windows 崩溃记录查询失败，当前显示的是缓存记录。' if state=='unavailable' else '仅记录系统确认的崩溃，没有记录不代表没有出错。'
    return {'logs':redact('\n'.join(lines))[-MAX_RECORD:],'crashes':events,'directory':str(ROOT),'hint':hint}

def trim_exports(directory,keep=5):
    """Keep only the newest diagnostic packages; the folder otherwise grows without bound."""
    try:files=sorted((path for path in Path(directory).glob('可可助手诊断-*.zip') if path.is_file()),key=lambda path:path.stat().st_mtime_ns,reverse=True)
    except OSError:return
    for path in files[keep:]:
        try:path.unlink()
        except OSError:pass

def export(native_report=None):
    refresh_windows_events()
    with _lock:events,state=list(_events),_events_state
    summary={'system':platform.platform(),'architecture':platform.machine(),'events':events,
             'event_query':state,'generated':datetime.now(timezone.utc).isoformat(),
             'generated_local':datetime.now().astimezone().isoformat()}
    if native_report is not None:
        try:summary['native']=native_report()
        except Exception:
            failure('导出时无法核对游戏组件')
            summary['native']={'state':'unavailable'}
    destination=ROOT/'exports';destination.mkdir(exist_ok=True)
    path=destination/('可可助手诊断-'+datetime.now().strftime('%Y%m%d-%H%M%S')+'-'+secrets.token_hex(3)+'.zip')
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as archive:
        for source in sorted(ROOT.glob('*.log*')):
            if not LOG_NAME.fullmatch(source.name) or source.is_symlink():continue
            try:
                if source.is_file():data=_read_log(source)
                else:continue
            except OSError:
                summary.setdefault('unreadable_logs',[]).append(source.name)
                continue
            archive.writestr(source.name,redact(data))
        archive.writestr('system.json',json.dumps(summary,ensure_ascii=False,indent=2))
    trim_exports(destination,keep=5)
    return path
