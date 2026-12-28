"""Portable support utility. Runs independently of KekeAssistant and HTGame."""
import argparse
from datetime import datetime
import json
import os
import platform
from pathlib import Path
import queue
import re
import threading
import zipfile

import diagnostics
import startup_check
import support_info
from startup_evidence import evidence, module, records, dump_metadata
from game_directory import find_game_directories
from native.runtime_check import runtime_issues

TITLE='可可助手 · 游戏启动诊断 2.0'
OUTCOMES=('点击启动后无反应','出现游戏进程后消失','黑屏或窗口闪退','弹出错误提示','卡在启动画面','已进入游戏','未测试或不确定')
HOST={'current':'与 1.21 组件匹配','previous':'匹配历史版本','missing':'未发现','conflict':'其他版本或文件','not_checked':'未核对'}


def snapshot(executable,outcome=6,error_code='',manager=None):
    if not 0<=outcome<len(OUTCOMES):raise ValueError('请选择现象')
    code=error_code.strip()
    if code and not re.fullmatch(r'(?i)(?:0x)?[0-9a-f]{8}',code):
        raise ValueError('错误码仅填 8 位十六进制数，例如 0xc0000005，也可留空。')
    exe=Path(executable) if executable else None
    if exe:
        if exe.name.lower()!='htgame.exe' or not exe.is_absolute() or exe.is_symlink():
            raise ValueError('请选择实际的 HTGame.exe 文件。')
        matches=find_game_directories(str(exe),discover=False)
        if len(matches)!=1 or Path(matches[0])!=exe.parent.resolve() or not exe.is_file():
            raise ValueError('未找到本机的 HTGame.exe，请重新选择。')
        exe=exe.resolve()
    diagnostics.refresh_windows_events()
    folder=exe.parent if exe else None
    state,crashes=diagnostics.game_crashes(folder)
    report={'generated':datetime.now().astimezone().isoformat(),'native':{'state':'unavailable'},
            'event_query':state,'events':crashes,'timeline':[]}
    try:
        if manager is None:manager=startup_check.ComponentManager(diagnostics.ROOT.parent/'native-components')
        report['native']=manager.compatibility_report(str(folder) if folder else None)
    except Exception as error:report['collection_error']=type(error).__name__
    try:report['timeline']=startup_check._timeline(diagnostics.ROOT,folder)
    except Exception:report['timeline_unavailable']=True
    report['assistant_crashes']=[dict(row) for row in diagnostics.recent()['crashes']
                                 if row['application'].lower()!='htgame.exe']
    for row in report['events']+report['assistant_crashes']:
        name=row['module']
        row['module']=module(name)
        row['unloaded']=name.lower().endswith('_unloaded')
        matches=startup_check.timestamp_matches(row,report['native'].get('game_d3d12'),report['native'].get('system_d3d12'))
        if matches:row['timestamp_matches']=matches
        try:row['local_time']=datetime.fromisoformat(row['time'].replace('Z','+00:00')).astimezone().isoformat()
        except ValueError:pass
        if not re.fullmatch(r'(?i)(?:0x)?[a-f0-9]{8}',row['code']):row['code']='unknown'
    report.update(schema=2,tool='2.0',reference='1.21',outcome=OUTCOMES[outcome],
                  error_code=code.lower() or None,evidence=evidence(exe,Path(os.environ['LOCALAPPDATA'])))
    dump_folder=Path(os.environ['LOCALAPPDATA'])/'CrashDumps'
    report['assistant_dumps']={app:records(dump_folder,app+'.*.dmp',lambda p:dump_metadata(p,None),2)
                               for app in ('KekeAssistant.exe','KekeAssistantApp.exe','nte-core.exe')}
    for name,fn in [('environment',lambda:support_info.environment(exe)),('assistant_logs',support_info.log_summary)]:
        try:report[name]=fn()
        except Exception as error:report[name]={'status':'unavailable','reason':type(error).__name__}
    return report


def integrated_export(manager,root,manifest,configuration):
    """Single user-facing export, including available data if the game is absent."""
    import secrets
    folder=diagnostics.ROOT/'exports'
    folder.mkdir(parents=True,exist_ok=True)
    path=folder/('可可助手诊断-'+datetime.now().strftime('%Y%m%d-%H%M%S')+'-'+secrets.token_hex(3)+'.zip')
    selected=manager.config.get('game_directory','') if manager else ''
    exe=None
    if selected:
        try:
            matches=find_game_directories(selected,discover=False)
            if len(matches)==1:exe=Path(matches[0])/'HTGame.exe'
        except (ValueError,OSError):pass
    try:report=snapshot(exe,manager=manager)
    except (ValueError,OSError):
        exe=None
        report=snapshot(None,manager=manager)
    try:report['application']=support_info.application(root,manifest,configuration,manager)
    except Exception as error:report['application']={'status':'unavailable','reason':type(error).__name__}
    report['reference']=manifest.get('version')
    system={'schema':2,'generated':report['generated'],'event_query':report['event_query'],
            'system':platform.platform(),'architecture':platform.machine(),
            'native':report['native'],'events':report['events']+report['assistant_crashes'],
            'environment':report['environment'],'application':report['application']}
    if report.get('collection_error'):system['collection_error']=report['collection_error']
    notice='' if exe else '未确认游戏目录，已跳过游戏程序文件检查。'
    with zipfile.ZipFile(path,'x',zipfile.ZIP_DEFLATED) as z:
        z.writestr('诊断摘要.txt',('可可助手 '+str(manifest.get('version'))+'\n'+notice+describe(report)).encode('utf-8-sig'))
        for name,data in [('system',system),('assistant',{'logs':report['assistant_logs'],'dumps':report['assistant_dumps']}),
                          ('game',report['evidence']),('deployment',report['timeline'])]:
            z.writestr(name+'.json',json.dumps(data,ensure_ascii=False,indent=2))
    diagnostics.trim_exports(folder,keep=5)
    return path,notice


def describe(report):
    native=report['native']
    host=native.get('host',{})
    rows=report['events']
    state='与内置版本匹配' if host.get('state')=='current' else HOST.get(host.get('state'),'无法核对')
    owner='（助手登记）' if host.get('managed') else ''
    ev=report['evidence']
    ue=ev['ue_crashes'].get('items',[])
    dumps=ev['windows_dumps'].get('items',[])+[d for c in ue for d in c.get('dumps',[]) if isinstance(d,dict)]
    lines=[report.get('generated_local',report['generated'])+'  '+report['outcome'],
           '游戏目录 d3d12.dll　'+state+owner,
           'Windows 游戏崩溃记录　'+(str(len(rows))+' 条' if report['event_query']=='ok' else '查询不可用'),
           f'游戏崩溃报告　{len(ue)} 份　已解析转储　{sum("modules" in d for d in dumps)} 份']
    if rows:
        row=rows[0]
        lines.append('最近记录　'+row.get('local_time',row['time'])+'  '+row['module']+('_unloaded' if row['unloaded'] else '')+'  '+row['code'])
    if native.get('state')!='checked':lines.append('组件核对未完成，请保留报告。')
    lines.extend(runtime_issues(native.get('runtime_libraries',[])))
    return '\n'.join(lines)


def compare(reports):
    if len(reports)!=2:return {}
    a,b=reports
    def status(r):return r['native'].get('host',{}).get('state','not_checked')
    def build(r):return (r['evidence'].get('game_build') or {}).get('sha256')
    delta=[r for r in b['events'] if r not in a['events'] and
           datetime.fromisoformat(r['time'].replace('Z','+00:00'))>=datetime.fromisoformat(a['generated'])]
    return {'host_states':[status(a),status(b)],'same_game_build':build(a)==build(b) if build(a) and build(b) else None,
            'outcomes':[a['outcome'],b['outcome']],'new_windows_events':delta,
            'event_queries':[r['event_query'] for r in reports]}


def export(reports,path):
    path=Path(path)
    if path.suffix.lower()!='.zip' or len(reports) not in (1,2):raise ValueError('请选择新的 ZIP 文件名。')
    summary='\n\n'.join(label+'次采集\n'+describe(r) for label,r in zip(('第一','第二'),reports))
    delta=compare(reports)
    if delta:
        summary+='\n\n两次采集间新增 Windows 游戏崩溃记录　'+str(len(delta['new_windows_events']))+' 条'
        if delta['host_states'][1]!='missing':summary+='\n第二次未确认游戏目录宿主已移除。'
        if delta['same_game_build'] is False:summary+='\n两次游戏程序不同，需考虑游戏更新的影响。'
    summary+='\n\n历史记录需要按时间核对。没有记录不能排除故障。磁盘文件存在不代表游戏已加载。'
    with zipfile.ZipFile(path,'x',zipfile.ZIP_DEFLATED) as z:
        z.writestr('诊断摘要.txt',summary.encode('utf-8-sig'))
        for i,r in enumerate(reports,1):
            z.writestr(f'snapshot-{i}.json',json.dumps(r,ensure_ascii=False,indent=2))
        if delta:z.writestr('comparison.json',json.dumps(delta,ensure_ascii=False,indent=2))
    with zipfile.ZipFile(path) as z:
        if z.testzip() is not None:raise OSError('报告校验失败，请换一个保存位置。')


def gui():
    import tkinter as tk
    from tkinter import ttk,filedialog,messagebox
    window=tk.Tk()
    window.title(TITLE)
    window.configure(bg='#f2f6f8')
    window.resizable(True,True)
    style=ttk.Style()
    style.theme_use('clam')
    style.configure('.',font=('Microsoft YaHei UI',10))
    style.configure('TButton',padding=(12,8),background='#e2ebef',borderwidth=0)
    style.configure('Go.TButton',background='#006d64',foreground='white')
    style.map('Go.TButton',background=[('disabled','#87999f'),('active','#00554f')])
    main=tk.Frame(window,bg='#f2f6f8',padx=24,pady=18)
    main.pack(fill='both',expand=True)
    def label(text,size=10,bold=False):
        w=tk.Label(main,text=text,font=('Microsoft YaHei UI',size,'bold' if bold else 'normal'),
                   justify='left',anchor='w',bg='#f2f6f8',fg='#153649',wraplength=680)
        w.pack(fill='x',pady=4)
        return w
    label('游戏启动诊断',18,True)
    label('本机分析助手和游戏已有日志及崩溃文件、系统与硬件、显卡驱动和运行库。只导出排障字段，不含日志正文、内存转储、账号或完整路径。不会上传。')
    label('1   选择实际启动的 HTGame.exe',11,True)
    loc=tk.StringVar()
    folder=ttk.Frame(main)
    folder.pack(fill='x',pady=4)
    ttk.Entry(folder,textvariable=loc,state='readonly',width=50).pack(side='left',expand=True,fill='both')
    def choose():
        value=filedialog.askopenfilename(title='选择 HTGame.exe',filetypes=[('异环','HTGame.exe')])
        if value:loc.set(value)
    browse=ttk.Button(folder,text='选择程序…',command=choose)
    browse.pack(side='right')
    try:
        config=json.loads((diagnostics.ROOT.parent/'native-components/settings.json').read_bytes())
        candidates=find_game_directories(config.get('game_directory',''),discover=False) if config.get('game_directory') else []
        if len(candidates)==1:loc.set(str(Path(candidates[0])/'HTGame.exe'))
    except Exception:pass
    stage=label('2   保留闪退现场，选择最近一次启动的现象',11,True)
    controls=ttk.Frame(main)
    controls.pack(fill='x',pady=4)
    symptom=ttk.Combobox(controls,values=OUTCOMES,state='readonly',width=23)
    symptom.current(6)
    symptom.pack(side='left',expand=True,fill='x')
    ttk.Label(controls,text='  错误码（选填） ').pack(side='left')
    code=ttk.Entry(controls,width=14)
    code.pack(side='left',fill='y')
    help_text=label('先不要重新部署。点击采集会核对游戏文件、显卡驱动、部署记录、运行库和已有崩溃报告。')
    output=tk.Text(main,height=7,width=72,font=('Microsoft YaHei UI',10),relief='flat',wrap='word',
                   padx=10,pady=8,state='disabled',fg='#17374b')
    output.pack(fill='both',expand=True,pady=7)
    def show(text):
        output.configure(state='normal')
        output.delete('1.0','end')
        output.insert('end',text)
        output.configure(state='disabled')
    show('若已移除组件，直接采集当前状态即可。无需为了诊断反复启动游戏。')
    reports=[]
    saved=[False]
    q=queue.Queue()
    def done():
        try:data=q.get_nowait()
        except queue.Empty:
            window.after(120,done)
            return
        progress.stop()
        progress.configure(value=0)
        if isinstance(data,Exception):
            show(str(data) if isinstance(data,ValueError) else '无法完成采集，请确认游戏目录可读取。')
        else:
            reports.append(data)
            saved[0]=False
            show(describe(data))
            symptom.current(6)
            code.configure(state='normal')
            code.delete(0,'end')
            code.configure(state='disabled')
            if len(reports)==1:
                stage.configure(text='2   可直接导出，也可移除组件后再采集一次')
                help_text.configure(text='可选对照：退出游戏，在助手中移除助手部署的组件。用原启动器测试一次，选好新现象再点对照采集。移除失败请直接导出。')
                collect_btn.configure(text='对照采集')
            else:
                stage.configure(text='2   两次采集已完成')
                help_text.configure(text='点击导出，发送同一个 ZIP 即可。无需重新部署。')
        browse.configure(state='disabled' if reports else 'normal')
        collect_btn.configure(state='normal' if len(reports)<2 else 'disabled')
        save_btn.configure(state='normal' if reports else 'disabled')
        symptom.configure(state='readonly' if len(reports)<2 else 'disabled')
        if len(reports)<2:code.configure(state='normal')
    def start():
        if not loc.get():choose()
        if not loc.get():return
        args=(loc.get(),symptom.current(),code.get())
        for widget in (collect_btn,save_btn,browse,symptom,code):widget.configure(state='disabled')
        show('正在读取本机记录，请稍候…')
        progress.start(12)
        def run():
            try:q.put(snapshot(*args))
            except Exception as e:q.put(e)
        threading.Thread(target=run,daemon=True).start()
        window.after(120,done)
    def save():
        name='可可助手启动诊断-'+datetime.now().strftime('%Y%m%d-%H%M%S')+'.zip'
        path=filedialog.asksaveasfilename(title='保存新报告',initialfile=name,initialdir=str(Path.home()),
                    defaultextension='.zip',filetypes=[('诊断包','*.zip')])
        if not path:return
        try:export(reports,path)
        except FileExistsError:messagebox.showerror(TITLE,'文件已存在，请另选名称。')
        except Exception:messagebox.showerror(TITLE,'保存失败，请换一个保存位置。')
        else:
            saved[0]=True
            messagebox.showinfo(TITLE,'报告已保存。请将这个 ZIP 发给开发者。\n'+path)
    progress=ttk.Progressbar(main,mode='indeterminate')
    progress.pack(fill='x',pady=(0,10))
    actions=tk.Frame(main,bg='#f2f6f8')
    actions.pack(fill='x')
    collect_btn=ttk.Button(actions,text='开始采集',command=start)
    collect_btn.pack(side='left')
    save_btn=ttk.Button(actions,text='导出诊断包…',style='Go.TButton',command=save,state='disabled')
    save_btn.pack(side='right')
    def close():
        if reports and not saved[0] and not messagebox.askyesno(TITLE,'本次采集尚未导出，确定退出吗？'):return
        window.destroy()
    window.protocol('WM_DELETE_WINDOW',close)
    window.mainloop()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--game-exe',type=Path)
    parser.add_argument('--output',type=Path)
    args=parser.parse_args()
    if args.game_exe or args.output:
        if not args.game_exe or not args.output:parser.error('Both arguments required')
        export([snapshot(args.game_exe)],args.output)
    else:gui()
