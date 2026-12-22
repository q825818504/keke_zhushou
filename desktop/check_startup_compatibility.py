"""Offline startup, rollback and support-report regressions. Never start a game."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
import zipfile

import diagnostics
from game_directory import LAYOUT
from native.components import ComponentManager
from native import runtime_check as crt
import prerequisites
import startup_check


def sha(content):
    return hashlib.sha256(content).hexdigest()


def event_xml(directory, location='game', *, legacy=False, start_seconds=3):
    when = datetime(2026, 12, 21, 13, 14, 59, tzinfo=timezone.utc)
    start = int(when.timestamp() - start_seconds) * 10_000_000 + 116444736000000000
    module = {'game': str(directory / 'd3d12.dll'), 'unknown': 'unknown',
              'system': os.environ.get('SystemRoot', r'C:\Windows') + r'\System32\d3d12.dll'}[location]
    fields = {'AppName': 'HTGame.exe', 'AppVersion': '1.6.0.0', 'AppTimeStamp': '6b000000',
              'ModuleName': 'd3d12.dll_unloaded', 'ModuleVersion': '6.3.6.0',
              'ModuleTimeStamp': '6aed48a8', 'ExceptionCode': 'c0000005',
              'FaultingOffset': '0000000000001234', 'ProcessId': '0x1234',
              'ProcessCreationTime': hex(start), 'AppPath': str(directory / 'HTGame.exe'),
              'ModulePath': module, 'IntegratorReportId': 'not-for-export'}
    from xml.sax.saxutils import escape
    values = ''.join(f'<Data>{escape(v)}</Data>' if legacy else f'<Data Name="{k}">{escape(v)}</Data>'
                     for k, v in fields.items())
    return ('<Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event">'
            '<System><TimeCreated SystemTime="2026-12-21T13:14:59.0000000Z"/></System>'
            f'<EventData>{values}</EventData></Event>')


class Fixture(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.logs = self.root / 'logs'
        self.logs.mkdir()
        self.enterContext(patch.object(diagnostics, 'ROOT', self.logs))
        self.enterContext(patch.object(diagnostics, '_events', []))
        self.enterContext(patch.object(diagnostics, '_app_directories', {}))
        self.enterContext(patch.object(diagnostics, '_events_state', 'not_checked'))
        self.game = self.root.joinpath('模拟游戏 & private-installation', *LAYOUT)
        self.game.mkdir(parents=True)
        self.exe = self.game / 'HTGame.exe'
        self.exe.write_bytes(b'fixture, never execute')

    def windows_events(self, **kwargs):
        xml = event_xml(self.game, **kwargs)
        return patch.object(diagnostics.subprocess, 'run', return_value=Mock(returncode=0, stdout=xml.encode('utf-16')))


class DiagnosticTests(Fixture):
    def test_timeline_separates_failed_request_from_successful_deploy_across_rotation(self):
        time = '2026-12-21 20:38:00,000 '
        first = 'Thread-12 (process_request_thread) '
        second = 'Thread-18 (process_request_thread) '
        start = '原生组件操作开始 '
        (self.logs/'user.log.1').write_text(
            time+'INFO '+first+start+'{"action":"deploy","requested_game_directory":""}\n'
            +time+'INFO '+second+start+json.dumps({'action':'deploy','requested_game_directory':str(self.game)})+'\n',
            encoding='utf-8')
        (self.logs/'user.log').write_text(
            time+'ERROR '+first+'原生读取、装备或组件操作失败\nValueError: private value\n'
            +time+'INFO '+second+'原生组件操作完成 {"action":"deploy","deployment_ready":true}\n'
            +time+'INFO '+first+start+'{"action":"remove"}\n',encoding='utf-8')
        timeline=startup_check._timeline(self.logs,self.game)
        self.assertEqual([r.get('outcome') for r in timeline],['failed','completed',None,None])
        self.assertEqual(timeline[0]['directory'],'empty')
        self.assertEqual(timeline[2]['directory'],'selected')
        self.assertNotIn('private',json.dumps(timeline))

    def test_player_file_picker_saves_only_after_confirming(self):
        import sys
        output=self.root/'report.json'
        report={'native':{'runtime_libraries':[]}, 'event_query':'ok', 'events':[]}
        with patch.object(sys,'argv',['startup_check.py']),patch('tkinter.Tk') as root, \
             patch('tkinter.messagebox.askokcancel',return_value=True), \
             patch('tkinter.filedialog.askopenfilename',return_value=str(self.exe)), \
             patch('tkinter.messagebox.askyesno',side_effect=[False,True]), \
             patch('tkinter.filedialog.asksaveasfilename',return_value=str(output)) as choose, \
             patch('tkinter.messagebox.showinfo'), patch.object(startup_check,'collect',return_value=report):
            startup_check.main()
            self.assertFalse(output.exists())
            choose.assert_not_called()
            startup_check.main()
            self.assertEqual(json.loads(output.read_text(encoding='utf-8')),report)
            self.assertEqual(root.return_value.destroy.call_count,2)

    def test_whole_rotating_log_and_recent_tail_redact_personal_fields(self):
        payload = json.dumps({'uid':'123456789123','account_uid':'8675309923',
                              'path':r'C:\Users\Private User\app', 'token':'secret with spaces',
                              'authorization':'Bearer confidential'})
        line = '读取环境记录 ' + 'x' * 540 + '\n'
        text = 'BEGIN\n' + line * 85 + payload + '\nEND-DEPLOY\n'
        for name in ['user.log', 'user.log.1', 'user-fault.previous.log']:
            (self.logs / name).write_text(text, encoding='utf-8')
        for name in ['inventory.json','user.log.private','token.log','user.log.zip','user.log.5']:
            (self.logs / name).write_text('not included', encoding='utf-8')
        with patch.object(diagnostics, 'refresh_windows_events'):
            with zipfile.ZipFile(diagnostics.export()) as z:
                self.assertEqual(set(z.namelist()), {'user.log','user.log.1','user-fault.previous.log','system.json'})
                for name in set(z.namelist())-{'system.json'}:
                    contents = z.read(name).decode()
                    self.assertGreater(len(contents),16000)
                    self.assertTrue(contents.startswith('BEGIN') and contents.rstrip().endswith('END-DEPLOY'))
                    for private in ('123456789123','8675309923','Private User','confidential','secret with spaces'):
                        self.assertNotIn(private,contents)
                    self.assertEqual(json.loads(contents.splitlines()[-2])['uid'],'[已隐藏]')
            tail = diagnostics.recent()['logs']
            self.assertLessEqual(len(tail),16000)
            self.assertTrue(tail.endswith('END-DEPLOY'))

    def test_large_fault_file_retains_newest_complete_records(self):
        path = self.logs / 'user-fault.log'
        path.write_bytes(b'old\n'*500+b'failure at end\n')
        with patch.object(diagnostics,'MAX_LOG_BYTES',128):
            self.assertTrue(diagnostics._read_log(path).endswith('failure at end\n'))

    @unittest.skipUnless(os.name=='nt','Windows Application Error')
    def test_named_and_legacy_event_fields_keep_location_without_private_paths(self):
        for legacy in (True,False):
            for location,expected in [('game','application'),('system','system'),('unknown','unknown')]:
                with self.subTest(legacy=legacy, location=location), self.windows_events(legacy=legacy,location=location):
                    rows = diagnostics.refresh_windows_events()
                    self.assertEqual(len(rows),1)
                    event = rows[0]
                    self.assertEqual(event['module_location'],expected)
                    self.assertEqual(event['process_age_ms'],3000)
                    self.assertEqual(event['module_timestamp'],'6aed48a8')
                    self.assertEqual(event['fault_offset'],'0000000000001234')
                    self.assertNotIn('private-installation',json.dumps(rows))
                    self.assertNotIn('not-for-export',json.dumps(rows))
                    self.assertEqual(len(diagnostics.possible_host_crashes(self.game)),int(location!='system'))
                    self.assertFalse(diagnostics.possible_host_crashes(self.root/'different-installation'))

    def test_no_native_report_does_not_prevent_export(self):
        with patch.object(diagnostics,'refresh_windows_events'), patch.object(diagnostics,'failure'):
            with zipfile.ZipFile(diagnostics.export(Mock(side_effect=OSError()))) as z:
                self.assertEqual(json.loads(z.read('system.json'))['native']['state'],'unavailable')

    def test_timestamp_matching_does_not_treat_missing_or_shared_metadata_as_identity(self):
        row={'module':'d3d12.dll_unloaded','module_timestamp':'0x6AED48A8'}
        game={'timestamp':'6aed48a8'}
        system={'timestamp':'c47698f7'}
        self.assertEqual(crt.timestamp_matches(row,game,system),['game'])
        self.assertEqual(crt.timestamp_matches(row,game,game),['game','system'])
        self.assertEqual(crt.timestamp_matches(row,None,system),[])
        self.assertEqual(crt.timestamp_matches({**row,'module_timestamp':'00000000'},game,system),[])

    @unittest.skipUnless(os.name=='nt','Windows event query')
    def test_standalone_report_is_filtered_and_read_only(self):
        (self.game/'keke_uid.txt').write_text('uid=123456789123',encoding='utf-8')
        (self.logs/'user.log').write_text(
            '2026-12-21 20:31:31,627 INFO MainThread 正式程序版本 {"version":"1.13"}\n'
            'unrelated data ' + 'x'*18000 +
            '\n2026-12-21 20:57:31,444 INFO Worker 原生组件操作完成 '
            '{"action":"deploy","deployment_ready":true,"private":"hidden","uid":"123456789123"}\n'
            '2026-12-21 20:57:35,111 INFO Worker 原生组件操作完成 {"action":"remove",\n',
            encoding='utf-8')
        before = {p: p.stat().st_mtime_ns for p in self.root.rglob('*')}
        with self.windows_events():
            report = startup_check.collect(self.exe)
        self.assertEqual(before, {p:p.stat().st_mtime_ns for p in self.root.rglob('*')})
        self.assertEqual(len(report['timeline']),2)
        self.assertTrue(report['timeline'][-1]['all_files_match'])
        self.assertEqual(report['events'][0]['directory_match'],True)
        self.assertEqual(report['native']['host']['state'],'missing')
        result = self.root/'result.json'
        startup_check.save(report,result)
        with self.assertRaises(FileExistsError):
            startup_check.save({},result)
        raw = result.read_text(encoding='utf-8')
        self.assertEqual(json.loads(raw),report)
        for private in ('private-installation','hidden','123456789123','not-for-export','unrelated data'):
            self.assertNotIn(private,raw)


class DeploymentTests(Fixture):
    def setUp(self):
        super().setUp()
        self.library = self.enterContext(patch('native.components.runtime_libraries',return_value=[]))
        self.bundle = self.root/'bundle'
        self.bundle.mkdir()
        self.host = self.game/'d3d12.dll'
        self.plugin = self.game/'plugins/NTE_PluginCombat.dll'
        self.sig = self.game/'plugins/NTE_PluginCombat.dll.sig'
        self.plugin.parent.mkdir()
        self.files = {'d3d12.dll':b'old-host','plugins/NTE_PluginCombat.dll':b'plugin',
                      'plugins/NTE_PluginCombat.dll.sig':b'signature'}
        self.old = {n:sha(v) for n,v in self.files.items()}
        for name,content in self.files.items():
            path = self.bundle/name
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(content)
        self.identity = {'files':self.old.copy(),'deployment':list(self.old),'layout':'native-plugins-v3',
                         'core_version':'0.4.8','roles':{'host':'d3d12.dll'}}
        self.manager = ComponentManager(self.root/'native-components',self.bundle,lambda:[],self.identity,lambda:[])
        self.ledger = self.manager._ledger(self.game)

    def upgrade(self):
        (self.bundle/'d3d12.dll').write_bytes(b'new-host')
        self.identity['files']['d3d12.dll'] = sha(b'new-host')
        self.identity['previous_deployments'] = [self.old]

    def test_upgrade_after_reusing_identical_plugins_only_removes_owned_host(self):
        self.plugin.write_bytes(b'plugin')
        self.sig.write_bytes(b'signature')
        self.manager.deploy(str(self.game))
        self.assertEqual(list(json.loads(self.ledger.read_text(encoding='utf-8'))['created']),['d3d12.dll'])
        self.upgrade()
        report=self.manager.compatibility_report(str(self.exe))
        self.assertTrue(report['host']['managed'])
        self.assertEqual(report['host']['state'],'previous')
        self.assertEqual(report['ledger'],'previous')
        with self.assertRaisesRegex(ValueError,'移除助手部署'):
            self.manager.deploy(str(self.game))
        self.manager.remove(str(self.exe))
        self.assertFalse(self.host.exists())
        self.assertEqual(self.plugin.read_bytes(),b'plugin')
        self.assertEqual(self.sig.read_bytes(),b'signature')
        self.assertTrue(self.manager.deploy(str(self.game))['deployment_ready'])
        self.assertEqual(self.host.read_bytes(),b'new-host')

    def test_partial_record_requires_matching_shared_files_and_unchanged_owned_host(self):
        self.sig.write_bytes(b'signature')
        self.manager.deploy(str(self.game))
        self.upgrade()
        for path in (self.host,self.plugin,self.sig):
            original=path.read_bytes()
            path.write_bytes(b'changed')
            with self.subTest(name=path.name), self.assertRaises(ValueError):
                self.manager.remove(str(self.game))
            self.assertTrue(self.host.exists())
            path.write_bytes(original)
        self.sig.unlink()
        with self.assertRaises(ValueError):
            self.manager.remove(str(self.game))
        self.assertTrue(self.host.exists())

    def test_interrupted_subset_rollback_preserves_replaced_host(self):
        self.sig.write_bytes(b'signature')
        self.manager.deploy(str(self.game))
        self.upgrade()
        self.manager.process_reader=Mock(side_effect=[[],[],[{'pid':99}]])
        with self.assertRaisesRegex(ValueError,'移除期间启动'):
            self.manager.remove(str(self.game))
        self.assertFalse(self.host.exists())
        self.host.write_bytes(b'unrelated-replacement')
        self.manager.process_reader=lambda:[]
        self.manager.remove(str(self.game))
        self.assertFalse(self.plugin.exists())
        self.assertEqual(self.sig.read_bytes(),b'signature')
        self.assertEqual(self.host.read_bytes(),b'unrelated-replacement')

    def test_preexisting_or_untracked_host_can_never_be_claimed(self):
        self.host.write_bytes(b'old-host')
        self.assertFalse(self.manager.deploy(str(self.game))['host']['managed'])
        self.upgrade()
        result=self.manager.remove(str(self.game))
        self.assertIn('已保留',result['message'])
        self.assertEqual(result['host']['state'],'previous')
        self.assertEqual(self.host.read_bytes(),b'old-host')

    def test_missing_broken_or_wrong_runtime_never_writes_or_blocks_removal(self):
        for state in ('missing','invalid','wrong_architecture','missing_exports'):
            self.library.return_value=[{'file':'msvcp140_atomic_wait.dll','source':'system','state':state}]
            with self.subTest(state=state),self.assertRaisesRegex(ValueError,'msvcp140_atomic_wait'):
                self.manager.deploy(str(self.game))
            self.assertFalse(self.host.exists() or self.plugin.exists() or self.ledger.exists())
        self.library.return_value=[]
        self.manager.deploy(str(self.game))
        self.library.return_value=[{'file':'msvcp140.dll','source':'game','state':'invalid'}]
        self.manager.remove(str(self.game))
        self.assertFalse(self.host.exists())

    def test_crash_hint_keeps_older_events_separate_and_never_auto_removes(self):
        self.manager.deploy(str(self.game))
        event={'application':'HTGame.exe','module':'D3D12.dll_unloaded','code':'0xc0000005',
               'time':'2020-01-01T00:00:00.000Z'}
        diagnostics._events=[event]
        self.assertEqual(self.manager.inspect(str(self.game))['host']['possible_crashes'],0)
        event['time']='2099-01-01T00:00:00.000Z'
        result=self.manager.inspect(str(self.game))
        self.assertIn('不要立即重新部署',result['message'])
        self.assertEqual(result['host']['possible_crashes'],1)
        self.assertTrue(self.host.exists())
        with patch.object(diagnostics,'refresh_windows_events'):
            with zipfile.ZipFile(diagnostics.export(self.manager.compatibility_report)) as z:
                native=json.loads(z.read('system.json'))['native']
                self.assertEqual(native['host']['sha256'],sha(b'old-host'))
                self.assertNotIn('private-installation',json.dumps(native))

    def test_unloaded_system_dll_with_known_distinct_timestamp_is_not_blame_for_current_host(self):
        self.manager.deploy(str(self.game))
        diagnostics._events=[{'application':'HTGame.exe','module':'d3d12.dll_unloaded','code':'c0000005',
                              'module_timestamp':'c47698f7','time':'2099-01-01T00:00:00Z'}]
        def metadata(path):
            return {'timestamp':'6aed48a8' if path==self.game else 'c47698f7'}
        with patch('native.components.d3d12_metadata',side_effect=metadata):
            self.assertEqual(self.manager.inspect(str(self.game))['host']['possible_crashes'],0)
            diagnostics._events[0]['module_timestamp']='6aed48a8'
            self.assertEqual(self.manager.inspect(str(self.game))['host']['possible_crashes'],1)

    def test_install_root_normalized_and_empty_directory_never_guessed_for_mutation(self):
        result=self.manager.inspect(str(self.game.parents[len(LAYOUT)-1]))
        self.assertEqual(result['game_directory'],str(self.game))
        for operation in (self.manager.deploy,self.manager.remove):
            with self.assertRaisesRegex(ValueError,'检测游戏目录'):
                operation('')
        self.assertFalse(self.host.exists())


@unittest.skipUnless(os.name=='nt','Windows file and installer checks')
class RuntimeTests(Fixture):
    def test_runtime_folder_precedence_and_older_local_warning(self):
        def probe(path, required):
            if path.parent==self.game:
                if path.name=='msvcp140.dll':return {'state':'older','version':'14.32.31326.0'}
                return {'state':'missing'}
            return {'state':'ok','version':'14.44.35211.0'}
        with patch.object(crt,'_probe',side_effect=probe):
            rows=crt.runtime_libraries(self.game)
        self.assertEqual(len(rows),4)
        selected=next(r for r in rows if r['file']=='msvcp140.dll')
        self.assertEqual(selected['source'],'game')
        self.assertEqual(selected['system']['state'],'ok')
        self.assertIn('游戏目录',crt.runtime_issues(rows)[0])
        self.assertEqual(crt.deployment_blockers(rows),[])

    def test_installer_does_not_accept_only_the_three_original_files(self):
        with patch('winreg.OpenKey'),patch('winreg.QueryValueEx',return_value=(1,4)), \
             patch.object(prerequisites,'runtime_libraries') as libraries:
            rows=[{'file':name,'state':'ok'} for name in crt.RUNTIME_IMPORTS]
            libraries.return_value=rows
            self.assertTrue(prerequisites.present('vcredist'))
            next(r for r in rows if r['file']=='msvcp140_atomic_wait.dll')['state']='missing'
            self.assertFalse(prerequisites.present('vcredist'))

    def test_invalid_app_local_runtime_is_reported_without_executing_it(self):
        (self.game/'msvcp140_atomic_wait.dll').write_bytes(b'broken')
        rows=crt.runtime_libraries(self.game)
        row=next(r for r in rows if r['file']=='msvcp140_atomic_wait.dll')
        self.assertEqual(row['state'],'invalid')
        self.assertEqual(row['source'],'game')
        self.assertTrue(crt.deployment_blockers(rows))


if __name__=='__main__':
    unittest.main(verbosity=2)
