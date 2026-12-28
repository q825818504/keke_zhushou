"""Local-only HTGame crash metadata. No process access, raw logs, dump memory or uploads."""
from datetime import datetime, timezone
import hashlib
import ntpath
import os
from pathlib import Path
import re
import struct
import xml.etree.ElementTree as ET

import diagnostics
from native.components import IDENTITY
from native.runtime_check import RUNTIME_IMPORTS, system_folder

GRAPHICS = ('dxgi.dll','d3d11.dll','d3d12.dll','d3d12core.dll','d3dcompiler_47.dll',
            'nvwgf2umx.dll','amdxc64.dll','atidxx64.dll','igd12umd64.dll','vulkan-1.dll',
            'nvngx_dlss.dll','nvngx_dlssg.dll','sl.interposer.dll','version.dll',
            'winmm.dll','dinput8.dll','dsound.dll','reshade64.dll','rtsshooks64.dll',
            'gameoverlayrenderer64.dll','discordhook64.dll','graphics-hook64.dll',
            'nvspcap64.dll','nahimicosd.dll','eossdk-win64-shipping.dll')
MODULES = set(GRAPHICS) | set(RUNTIME_IMPORTS) | {
    'htgame.exe','kekeassistant.exe','kekeassistantapp.exe','nte-core.exe','python312.dll',
    'webview2loader.dll','tcl86t.dll','tk86t.dll','onnxruntime.dll','kernel32.dll','kernelbase.dll','ntdll.dll','ucrtbase.dll','user32.dll',
    'win32u.dll','dxcore.dll','dbghelp.dll','dxcompiler.dll','dxil.dll',
    *(Path(n).name.lower() for n in IDENTITY['deployment'] if n.endswith('.dll'))}
MARKERS = {
    'access_violation':r'EXCEPTION_ACCESS_VIOLATION|0xc0000005|access violation',
    'device_removed':r'DXGI_ERROR_DEVICE_REMOVED|0x887A0005',
    'device_hung':r'DXGI_ERROR_DEVICE_HUNG|0x887A0006',
    'device_reset':r'DXGI_ERROR_DEVICE_RESET|0x887A0007',
    'gpu_crash':r'GPU crash|GPUCrash|D3D device being lost',
    'out_of_memory':r'Out of (?:video )?memory|ran out of memory',
    'dll_load_failed':r'Failed to load.*?\.dll|0xc0000135|0xc000007b|0xc0000142|0xc0000139',
    'assert':r'Assertion failed','fatal':r'Fatal error','unhandled':r'Unhandled Exception',
    'startup':r'LogInit:', 'graphics':r'LogRHI:', 'dx12':r'LogD3D12RHI:', 'dx11':r'LogD3D11RHI:',
    'engine_ready':r'Game Engine Initialized|Engine is initialized',
    'world':r'Bringing World|LogWorld:', 'exit':r'LogExit:|Engine exit requested'}
PATTERNS = {k:re.compile(v,re.I) for k,v in MARKERS.items()}


def utc(ts):
    return datetime.fromtimestamp(ts,timezone.utc).isoformat()


def module(name):
    name=ntpath.basename(name).lower().removesuffix('_unloaded')
    if name=='htgame':return 'htgame.exe'
    if name+'.dll' in MODULES:return name+'.dll'
    return name if name in MODULES else 'other'


def local_file(path):
    return path.is_file() and not path.is_symlink() and path.resolve()==path.absolute()


def dump_metadata(path,exe):
    """Only read stream headers, exception record and loaded/unloaded image lists."""
    with path.open('rb') as f:
        size=os.fstat(f.fileno()).st_size
        def read(offset,n):
            if offset<0 or n>8192 or offset+n>size:raise ValueError('bounds')
            f.seek(offset)
            b=f.read(n)
            if len(b)!=n:raise ValueError('short read')
            return b
        def unpack(offset,fmt):
            return struct.unpack('<'+fmt,read(offset,struct.calcsize('<'+fmt)))
        magic,_,count,table,_,stamp=unpack(0,'4s5I')
        if magic!=b'MDMP' or count>256:raise ValueError('unsupported dump')
        streams={}
        for i in range(count):
            kind,length,offset=unpack(table+12*i,'III')
            if kind in (4,6,14):
                if offset+length>size:raise ValueError('bad stream')
                streams[kind]=(offset,length)
        out={'modules':[],'fault_candidates':[],'unloaded_list':14 in streams}
        if stamp:out['time']=utc(stamp)
        address=None
        if 6 in streams:
            p,length=streams[6]
            if length<48:raise ValueError('exception record')
            code,_,_,address,n,_,op=unpack(p+8,'IIQQIIQ')
            out['code']=f'{code:08x}'
            if code==0xc0000005 and n:
                out['operation']={0:'read',1:'write',8:'execute'}.get(op,'unknown')
        for kind in (4,14):
            if kind not in streams:continue
            p,length=streams[kind]
            if kind==4:head,stride,num=4,108,unpack(p,'I')[0]
            else:head,stride,num=unpack(p,'III')
            if num>4096 or stride<24 or head<(4 if kind==4 else 12) or head+stride*num>length:
                raise ValueError('image list')
            for i in range(num):
                pos=p+head+stride*i
                base,span,_,timestamp,rva=unpack(pos,'Q4I')
                hit=address is not None and base<=address<base+span
                length_name=unpack(rva,'I')[0]
                if length_name>8192 or length_name%2:continue
                name=read(rva+4,length_name).decode('utf-16-le',errors='replace').rstrip('\0')
                key=module(name)
                if key=='htgame.exe' and kind==4 and ntpath.isabs(name):
                    out['directory_match']=ntpath.normcase(ntpath.normpath(name))==ntpath.normcase(str(exe)) if exe else None
                if key=='other' and not hit:continue
                row={'module':key,'state':'loaded' if kind==4 else 'unloaded',
                     'location':diagnostics._module_location(str(exe),name),
                     'timestamp':f'{timestamp:08x}','image_size':span}
                if kind==4:
                    sig,_,ms,ls=unpack(pos+24,'4I')
                    if sig==0xfeef04bd:row['version']=f'{ms>>16}.{ms&65535}.{ls>>16}.{ls&65535}'
                if hit:out['fault_candidates'].append(dict(row,offset=hex(address-base)))
                if len(out['modules'])<128:out['modules'].append(row)
        return out


def context(path,exe):
    if path.stat().st_size>2**21:raise ValueError('xml size')
    body=path.read_bytes()
    if b'<!DOCTYPE' in body.replace(b'\0',b'').upper():raise ValueError('doctype')
    data=ET.fromstring(body).find('RuntimeProperties')
    if data is None or (data.findtext('ExecutableName','').lower() not in ('htgame','htgame.exe')
                        and data.findtext('GameName')!='UE-HT'):raise ValueError('unknown context')
    out={}
    base=data.findtext('BaseDir','')
    if exe and ntpath.isabs(base):out['directory_match']=ntpath.normcase(ntpath.normpath(base))==ntpath.normcase(str(exe.parent))
    for tag in ('SecondsSinceStart','ProcessId','MemoryStats.TotalPhysicalGB','MemoryStats.AvailablePhysical'):
        value=data.findtext(tag,'')
        if re.fullmatch('[0-9]{1,16}',value):out[tag]=int(value)
    for tag in ('IsAssert','IsEnsure','IsStall','IsRequestingExit','MemoryStats.bIsOOM'):
        value=data.findtext(tag,'').lower()
        if value in ('true','false','1','0'):out[tag]=value in ('true','1')
    crash=data.findtext('CrashType','')
    out['type']=crash if crash in ('Crash','Assert','GPUCrash','Ensure','Stall','Hang','OutOfMemory','AbnormalShutdown') else 'other'
    engine=re.match(r'\d+\.\d+\.\d+',data.findtext('EngineVersion',''))
    if engine:out['engine']=engine.group()
    msg=data.findtext('ErrorMessage','')[:2048]
    out['signals']=[k for k,pattern in PATTERNS.items() if pattern.search(msg)]
    out['frames']=[]
    for line in data.findtext('PCallStack','').splitlines():
        match=re.fullmatch(r'\s*(\S+)\s+0x[0-9a-f]+\s*\+\s*(?:0x)?([0-9a-f]{1,12})\s*',line,re.I)
        if match:out['frames'].append([module(match[1]),match[2]])
        if len(out['frames'])>=24:break
    return out


def log_metadata(path):
    size=path.stat().st_size
    with path.open('rb') as stream:
        head=stream.read(65536)
        stream.seek(max(len(head),size-262144))
        data=head+b'\n'+stream.read(262144)
    text=data.decode('utf-16' if head.startswith((b'\xff\xfe',b'\xfe\xff')) else 'utf-8-sig',errors='replace')
    signals=[]
    for line in text.splitlines():
        line=line[:1024]
        for key,pattern in PATTERNS.items():
            if pattern.search(line):
                if key in signals:signals.remove(key)
                signals.append(key)
    return {'bytes':size,'observed_markers':signals,'sampled':size>327680}


def records(folder,pattern,parse,limit=5):
    result=[]
    try:
        if not folder.is_dir():return {'status':'absent','items':[]}
        if folder.resolve()!=folder.absolute():return {'status':'redirected','items':[]}
        files=sorted([(f.stat().st_mtime,f) for f in folder.glob(pattern) if local_file(f)],reverse=True)
    except OSError:return {'status':'unavailable','items':[]}
    for t,f in files[:limit]:
        try:item=parse(f)
        except Exception as error:item={'status':'unreadable','reason':type(error).__name__}
        item['modified_utc']=utc(t)
        result.append(item)
    return {'status':'ok' if result else 'empty','items':result}


def gpu_info():
    import winreg
    base=r'SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
    result=[]
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,base) as group:
        for i in range(winreg.QueryInfoKey(group)[0]):
            sub=winreg.EnumKey(group,i)
            if not re.fullmatch('[0-9]{4}',sub):continue
            try:
                with winreg.OpenKey(group,sub) as k:
                    name=winreg.QueryValueEx(k,'DriverDesc')[0]
                    version=winreg.QueryValueEx(k,'DriverVersion')[0]
                    if re.fullmatch(r'[\w .()®™+/-]{1,96}',name) and re.fullmatch(r'[\d.]{1,32}',version):
                        result.append({'model':name,'driver':version})
            except OSError:continue
    return result[:12]


def fingerprint(path):
    if not local_file(path):return None
    stat=path.stat()
    info={'size':stat.st_size,'modified_utc':utc(stat.st_mtime)}
    with path.open('rb') as f:
        if stat.st_size<=1024**3:info['sha256']=hashlib.file_digest(f,'sha256').hexdigest()
        if stat.st_size<64:return info
        f.seek(60)
        offset=struct.unpack('<I',f.read(4))[0]
        if offset<min(stat.st_size-12,2**20):
            f.seek(offset)
            if f.read(4)==b'PE\0\0':
                machine,_,stamp=struct.unpack('<HHI',f.read(8))
                info.update(machine=hex(machine),timestamp=f'{stamp:08x}')
    return info


def wer_report(path,exe):
    with path.open('rb') as f:raw=f.read(512*1024)
    text=raw.decode('utf-16' if raw.startswith((b'\xff\xfe',b'\xfe\xff')) else 'utf-8-sig',errors='replace')
    fields=dict(line.split('=',1) for line in text.splitlines() if '=' in line)
    if fields.get('EventType') not in ('APPCRASH','BEX64') or fields.get('Sig[0].Value','').lower()!='htgame.exe':
        return {'status':'unsupported'}
    result={'kind':fields['EventType']}
    app=fields.get('AppPath','')
    if exe and ntpath.isabs(app):result['directory_match']=ntpath.normcase(ntpath.normpath(app))==ntpath.normcase(str(exe))
    if fields['EventType']=='APPCRASH':
        name=fields.get('Sig[3].Value','')
        result.update(module=module(name),unloaded=name.lower().endswith('_unloaded'))
        for i,key in [(1,'app_version'),(2,'app_timestamp'),(4,'module_version'),(5,'module_timestamp'),(6,'code'),(7,'offset')]:
            v=fields.get(f'Sig[{i}].Value','')
            if re.fullmatch(r'(?:0x)?[\da-fA-F.]{1,32}',v):result[key]=v
    result['modules']=[{'module':module(v),'location':diagnostics._module_location(app or str(exe),v)}
                       for key,v in fields.items() if key.startswith('LoadedModule[') and module(v)!='other'][:80]
    return result


def system_events():
    """Keep timestamps only for display resets and application hangs."""
    import subprocess
    result={}
    for channel,number,label in [('System',4101,'display_reset'),('Application',1002,'game_hang')]:
        query=f'*[System[(EventID={number}) and TimeCreated[timediff(@SystemTime)<=604800000]]]'
        try:
            response=subprocess.run([str(system_folder()/'wevtutil.exe'),'qe',channel,'/q:'+query,
                '/f:xml','/c:80','/rd:true','/uni:true'],capture_output=True,timeout=6,
                creationflags=subprocess.CREATE_NO_WINDOW,check=True)
            xml=response.stdout.decode('utf-16').strip()
            tree=ET.fromstring(xml if xml.startswith('<Events') else '<Events>'+xml+'</Events>')
            dates=[]
            for event in tree.findall('{*}Event'):
                if number==4101:
                    provider=event.find('{*}System/{*}Provider')
                    if provider is None or provider.get('Name','').lower()!='display':continue
                elif not any((node.text or '').lower()=='htgame.exe'
                             for node in event.findall('{*}EventData/{*}Data')):continue
                when=event.find('{*}System/{*}TimeCreated')
                if when is not None:
                    dates.append(datetime.fromisoformat(when.get('SystemTime').replace('Z','+00:00')).isoformat())
            result[label]=dates[:24]
        except Exception:result[label]=None
    return result


def evidence(exe,local):
    folder=exe.parent if exe else None
    saved=local/'HT'/'Saved'
    def crash_group(xml):
        try:row=context(xml,exe)
        except Exception:row={'status':'unreadable_context'}
        row['dumps']=records(xml.parent,'*.dmp',lambda p:dump_metadata(p,exe),1)['items']
        return row
    entries={
        'other_events_utc':system_events,
        'display_drivers':gpu_info,
        'game_build':lambda:fingerprint(exe) if exe else None,
        'graphics_files':lambda:{name:fingerprint(folder/name) for name in GRAPHICS if local_file(folder/name)} if folder else {},
        'system_d3d12':lambda:fingerprint(system_folder()/'d3d12.dll'),
        'game_logs':lambda:records(saved/'Logs','HT*.log',log_metadata),
        'ue_crashes':lambda:records(saved/'Crashes','*/*.runtime-xml',crash_group),
        'windows_dumps':lambda:records(local/'CrashDumps','HTGame.exe.*.dmp',lambda p:dump_metadata(p,exe),3),
    }
    for label,base in [('local',local),('shared',Path(os.environ.get('ProgramData',r'C:\ProgramData')))]:
        for group in ('ReportArchive','ReportQueue'):
            path=base/'Microsoft/Windows/WER'/group
            entries[label+'_'+group]=lambda path=path:records(path,'AppCrash_HTGame.exe*/Report.wer',lambda p:wer_report(p,exe))
    report={}
    for name,fn in entries.items():
        try:report[name]=fn()
        except Exception as error:report[name]={'status':'unavailable','reason':type(error).__name__}
    return report
