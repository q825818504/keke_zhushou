"""Synthetic dumps contain no memory pages, live player data or executable code."""
import json
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import diagnostics
import launch_report as app
from startup_evidence import dump_metadata, wer_report, context, log_metadata


def fake_dump(directory):
    data=bytearray(1024)
    def put(offset,fmt,*values):struct.pack_into('<'+fmt,data,offset,*values)
    put(0,'4s5I',b'MDMP',42899,3,32,0,1712313456)
    put(32,'9I',4,112,100,14,36,220,6,168,300)
    put(100,'I',1)
    put(104,'Q4I',0x1000,0x1000,0,123,512)
    put(220,'III',12,24,1)
    put(232,'Q4I',0x5000,0x2000,0,0x6aed48a8,660)
    put(308,'IIQQIIQ',0xc0000005,0,0,0x5020,2,0,8)
    for off,name in [(512,str(Path(os.environ.get('SystemRoot','C:/Windows'))/'System32/d3d12.dll')),
                     (660,str(directory/'d3d12.dll'))]:
        raw=name.encode('utf-16-le')
        put(off,'I',len(raw))
        data[off+4:off+4+len(raw)]=raw
    data.extend(b'NEVER_SHARE_THIS_MEMORY')
    return data


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.base=Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.game=self.base/'PrivateGame'
        self.game.mkdir()
        self.exe=self.game/'HTGame.exe'
        self.exe.write_bytes(b'inert')
        self.enterContext(patch.dict(os.environ,{'LOCALAPPDATA':str(self.base),'ProgramData':str(self.base)}))
        self.enterContext(patch.object(diagnostics,'ROOT',self.base/'KekeAssistant/logs'))
        self.enterContext(patch.object(diagnostics,'_events',[]))
        self.enterContext(patch.object(diagnostics,'refresh_windows_events',return_value=[]))
        self.enterContext(patch('startup_evidence.system_events',return_value={}))
        self.crash=self.base/'HT/Saved/Crashes/Fake'
        self.crash.mkdir(parents=True)
        self.dmp=self.crash/'game.dmp'
        self.dmp.write_bytes(fake_dump(self.game))
        self.xml=self.crash/'CrashContext.runtime-xml'
        self.xml.write_text('<Root><RuntimeProperties><GameName>UE-HT</GameName>'
           '<CrashType>Crash</CrashType><ErrorMessage>EXCEPTION_ACCESS_VIOLATION private-user</ErrorMessage>'
           '<UserName>private-user</UserName><CommandLine>secret</CommandLine>'
           '<PCallStack>HTGame 0x112233 + 0123</PCallStack></RuntimeProperties></Root>',encoding='utf-8')

    def test_dump_separates_unloaded_host_and_system(self):
        report=dump_metadata(self.dmp,self.exe)
        self.assertEqual(report['operation'],'execute')
        self.assertEqual(report['modules'][0]['location'],'system')
        self.assertEqual(report['fault_candidates'],[{'module':'d3d12.dll','state':'unloaded','offset':'0x20',
                  'location':'application','image_size':8192,'timestamp':'6aed48a8'}])

    def test_no_sensitive_content_and_no_overwrite(self):
        out=self.base/'case.zip'
        report=app.snapshot(self.exe,1)
        app.export([report],out)
        with self.assertRaises(FileExistsError):app.export([report],out)
        with zipfile.ZipFile(out) as z:
            self.assertEqual(set(z.namelist()),{'snapshot-1.json','诊断摘要.txt'})
            payload=z.read('snapshot-1.json').decode()
            for private in ('secret','NEVER_SHARE_THIS_MEMORY','private-user','PrivateGame','112233'):
                self.assertNotIn(private,payload)
            record=json.loads(payload)['evidence']['ue_crashes']['items'][0]
            self.assertEqual(record['frames'],[['htgame.exe','0123']])
            self.assertEqual(record['signals'],['access_violation'])
            self.assertEqual(record['dumps'][0]['code'],'c0000005')

    def test_bad_artifacts_leave_other_evidence(self):
        self.xml.write_text('<!DOCTYPE data><data/>')
        self.dmp.write_bytes(b'MDMP')
        r=app.snapshot(self.exe)
        item=r['evidence']['ue_crashes']['items'][0]
        self.assertEqual(item['status'],'unreadable_context')
        self.assertEqual(item['dumps'][0]['status'],'unreadable')
        self.assertIn('runtime_libraries',r['native'])

    def test_wer_and_log_allowlist(self):
        p=self.base/'Report.wer'
        p.write_text('EventType=APPCRASH\nSig[0].Value=HTGame.exe\nSig[3].Value=d3d12.dll_unloaded\n'
                     'Sig[6].Value=c0000005\nUserName=private-user\nLoadedModule[0]='+str(self.game/'d3d12.dll'),encoding='utf-16')
        rec=wer_report(p,self.exe)
        self.assertTrue(rec['unloaded'])
        self.assertNotIn('private',str(rec).lower())
        self.assertEqual(rec['modules'][0]['location'],'application')
        p.write_text('LogInit: private-user\nLogD3D12RHI: DXGI_ERROR_DEVICE_REMOVED\n',encoding='utf8')
        self.assertEqual(set(log_metadata(p)['observed_markers']),{'startup','dx12','device_removed'})

    def test_comparison(self):
        a=app.snapshot(self.exe,1)
        b=app.snapshot(self.exe,5)
        b['events']=[{'time':'2001-01-01T00:00:00Z'},{'time':'2099-01-01T00:00:00Z'}]
        delta=app.compare([a,b])
        self.assertTrue(delta['same_game_build'])
        self.assertEqual(delta['new_windows_events'],b['events'][1:])

    def test_exe_and_code(self):
        with self.assertRaises(ValueError):app.snapshot(self.exe,0,'invalid 123')
        with self.assertRaises(ValueError):app.snapshot(self.base/'other.exe')

    def test_gui_commands(self):
        import tkinter as tk
        from tkinter import ttk
        output=self.base/'result.zip'
        errors=[]
        def run(root):
            root.withdraw()
            def items(parent):
                for w in parent.winfo_children():
                    if isinstance(w,ttk.Button):yield w
                    yield from items(w)
            def step():
                try:
                    buttons=list(items(root))
                    if buttons[-1].instate(['disabled']):
                        root.after(40,step)
                    elif buttons[-2].instate(['!disabled']):
                        buttons[-2].invoke()
                        root.after(40,step)
                    else:
                        buttons[-1].invoke()
                        root.destroy()
                except Exception as e:errors.append(e);root.destroy()
            list(items(root))[-2].invoke()
            root.after(40,step)
            root.after(12000,root.destroy)
            loop(root)
        loop=tk.Tk.mainloop
        with patch.object(tk.Tk,'mainloop',run),patch('tkinter.filedialog.askopenfilename',return_value=str(self.exe)), \
             patch('tkinter.filedialog.asksaveasfilename',return_value=str(output)),patch('tkinter.messagebox.showinfo'):
            app.gui()
        self.assertFalse(errors)
        with zipfile.ZipFile(output) as z:self.assertIn('comparison.json',z.namelist())

    def test_single_desktop_export_consent_and_privacy(self):
        from types import SimpleNamespace
        from urllib.request import Request,build_opener,ProxyHandler
        from urllib.error import HTTPError
        import runtime, threading
        from native.components import ComponentManager
        logs=diagnostics.ROOT
        logs.mkdir(parents=True)
        (logs/'user.log').write_text('2026-12-28 10:11:12,000 ERROR MainThread 界面错误 {"detail":"private-user abc@user.xx 123456789012"}\n'
             'ValueError: Bearer SampleSecret, [WinError 126]\n',encoding='utf-8')
        manager=ComponentManager(self.base/'components')
        manager.config['game_directory']=str(self.game)
        fake=SimpleNamespace(components=manager,status=lambda:{})
        (self.base/'public-manifest.json').write_text('{"version":"1.22","files":{}}',encoding='utf-8')
        server=runtime.public_server(self.base,0,inventory=fake)
        self.addCleanup(server.server_close)
        th=threading.Thread(target=server.serve_forever,args=(0.03,),daemon=True)
        th.start()
        self.addCleanup(th.join,2)
        self.addCleanup(server.shutdown)
        http=build_opener(ProxyHandler({}))
        base=f'http://127.0.0.1:{server.server_port}'
        with http.open(base+'/inventory/status') as r:token=json.load(r)['token']
        def request(body,origin=base):
            with http.open(Request(base+'/diagnostics/export',data=json.dumps(body).encode(),
                  headers={'Origin':origin,'X-Keke-Inventory':token,'Content-Type':'application/json'}),timeout=15) as r:
                return json.load(r)
        with patch.object(os,'startfile') as opened:
            for body,origin,expected in [({},base,400),({'consent':1},base,400),({'consent':True},'http://example.invalid',403)]:
                with self.assertRaises(HTTPError) as err:request(body,origin)
                self.assertEqual(err.exception.code,expected)
            self.assertFalse((logs/'exports').exists())
            data=request({'consent':True})
            opened.assert_called_once()
            with zipfile.ZipFile(data['file']) as z:
                self.assertEqual(set(z.namelist()),{'诊断摘要.txt','system.json','game.json','deployment.json','assistant.json'})
                whole=''.join(z.read(n).decode('utf-8') for n in z.namelist())
                for word in ('private-user','abc@user.xx','123456789012','PrivateGame','NEVER_SHARE_THIS_MEMORY','SampleSecret'):
                    self.assertNotIn(word,whole)
                self.assertIn('WinError 126',whole)
                self.assertEqual(json.loads(z.read('system.json'))['application']['client_version'],'1.22')
                self.assertEqual(json.loads(z.read('game.json'))['ue_crashes']['items'][0]['dumps'][0]['operation'],'execute')
            manager.config.clear()
            self.assertIn('跳过',request({'consent':True})['notice'])


if __name__=='__main__':unittest.main()
