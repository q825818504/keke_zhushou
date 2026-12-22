"""Isolated installer, startup and local HTTP checks for the desktop guide."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, Request

import installer_entry
from release_lifecycle import complete_user_guide, needs_user_guide
import runtime
from update_protocol import atomic_json


class UserGuideTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.install = self.root / '可可助手'
        self.active = self.install / 'active-version.json'
        self.exe = self.install / 'app/1.18/KekeAssistantApp.exe'
        self.data = self.root / 'profile'
        self.updates = self.data / 'updates/v2'
        self.marker = self.data / 'user-guide.json'
        self.public = self.root / 'public'
        self.enterContext(patch.object(runtime, 'APP_DATA', self.data))
        self.enterContext(patch.object(runtime, 'UPDATE_DATA', self.updates))
        self.enterContext(patch.object(runtime, 'diagnostics'))

    def required(self):
        return needs_user_guide(self.exe, self.data, self.updates)

    def run_setup(self):
        # All installer side effects (including registry and shortcuts) are fakes.
        dummy = self.root / 'dummy'
        dummy.write_bytes(b'fixture')
        manifest = {'version': '1.18', 'package': {}}

        def unpack(archive, staging):
            atomic_json(staging / '_internal/release-info.json', {'version': '1.18', 'public_key': 'fixture'})
            (staging / 'KekeAssistantApp.exe').touch()

        with patch('installer_entry.install_manifest', return_value=manifest), \
                patch('install_space.require', return_value={'expanded': 100}), patch('prerequisites.ensure'), \
                patch('installer_entry.download_package'), patch('installer_entry.safe_extract', side_effect=unpack), \
                patch('installer_entry.validated_config'), patch('installer_entry.sys.executable', str(dummy)), \
                patch('installer_entry.shortcut'), patch.dict('sys.modules', {'winreg': MagicMock()}):
            self.exe = installer_entry.install(self.install, 'fixture', lambda _: None) / 'KekeAssistantApp.exe'
        return json.loads(self.active.read_bytes())

    def test_repeated_setup_before_first_launch_still_requires_confirmation(self):
        self.assertIs(self.run_setup()['first_install'], True)
        self.assertIs(self.run_setup()['first_install'], True)
        self.assertFalse(self.marker.exists())
        self.assertTrue(self.required())
        complete_user_guide(self.data)
        self.run_setup()
        self.assertFalse(self.required())

    def test_upgrading_legacy_install_without_guide_or_update_history(self):
        atomic_json(self.active, {'version': '1.17', 'directory': 'app/1.17'})
        self.assertIs(self.run_setup()['first_install'], False)
        self.assertFalse(self.required())

    def test_pending_survives_exit_startup_ledger_and_upgrade(self):
        atomic_json(self.active, {'first_install': True})
        self.assertTrue(self.required())
        atomic_json(self.updates / 'highest-version.json', {'version': '1.19'})
        atomic_json(self.updates / 'release-seen.json', {'version': '1.18'})
        atomic_json(self.active, {'first_install': False})
        self.exe = self.install / 'app/1.19/KekeAssistantApp.exe'
        self.assertTrue(self.required())
        complete_user_guide(self.data)
        self.assertFalse(self.required())
        atomic_json(self.active, {'first_install': True})
        self.assertFalse(self.required())

    def test_old_installer_fresh_or_migrating_either_channel(self):
        atomic_json(self.active, {'version': '1.18'})
        self.assertTrue(self.required())
        for directory in (self.data, self.updates):
            for name in ('highest-version.json', 'release-seen.json'):
                with self.subTest(directory=directory, name=name):
                    self.marker.unlink()
                    atomic_json(directory / name, {'version': '1.17'})
                    self.assertFalse(self.required())
                    (directory / name).unlink()
                    self.assertFalse(self.required())

    def test_preview_does_not_claim_a_profile(self):
        self.assertFalse(self.required())
        self.assertFalse(needs_user_guide(self.root / 'preview/KekeAssistantApp.exe', self.data, self.updates))
        self.assertFalse(self.marker.exists())

    def test_startup_persists_pending_before_update_check(self):
        import user_entry
        bundle = self.exe.parent / '_internal'
        atomic_json(bundle / 'release-info.json', {'version': '1.18'})
        atomic_json(self.active, {'version': '1.18'})

        def interrupted_check(*args):
            self.assertEqual(json.loads(self.marker.read_bytes()), {'state': 'pending'})
            atomic_json(self.updates / 'highest-version.json', {'version': '1.19'})
            return None

        with patch.multiple(user_entry, BUNDLE=bundle, APP_DATA=self.data, UPDATE_DATA=self.updates), \
                patch('sys.executable', str(self.exe)), patch('sys.argv', [str(self.exe)]), \
                patch('user_entry.single_instance', return_value=True), patch('diagnostics.begin_session'), \
                patch('update_client.gate', side_effect=interrupted_check) as check:
            user_entry.main()
        check.assert_called_once()
        self.assertTrue(self.required())

    def test_confirmation_is_explicit_durable_and_retryable(self):
        atomic_json(self.active, {'first_install': True})
        atomic_json(self.public / 'public-manifest.json', {'files': {'index.html': ''}})
        atomic_json(self.public / 'release-notes.json', {'version': '1.18', 'notes': '本次更新'})
        (self.public / 'index.html').write_text('<!doctype html><html lang="zh-CN"><header></header></html>')
        inventory = SimpleNamespace(status=lambda: {}, select_account=lambda account: {'selected': account})
        server = runtime.public_server(self.public, 0, inventory=inventory, startup_warning='离线 <提示>',
                                       guide_required=self.required())
        self.addCleanup(server.server_close)
        worker = Thread(target=server.serve_forever, args=(0.025,), daemon=True)
        worker.start()
        self.addCleanup(worker.join, 2)
        self.addCleanup(server.shutdown)
        base = f'http://127.0.0.1:{server.server_port}'
        http = build_opener(ProxyHandler({}))

        def page(path='/index.html?desktop=user'):
            with http.open(base + path, timeout=3) as response:
                self.assertEqual(response.headers['Cache-Control'], 'no-store')
                return response.read().decode()

        token = json.loads(page('/inventory/status'))['token']

        def post(path, body=b'{}', auth=token, origin=base):
            headers = {'Content-Type': 'application/json', 'X-Keke-Inventory': auth, 'Origin': origin}
            with http.open(Request(base + path, data=body, headers=headers), timeout=3) as response:
                return json.load(response)

        required = 'data-guide-required="true"'
        self.assertIn(required, page('/'))
        self.assertIn(required, page('/index.html'))
        self.assertIn('离线 &lt;提示&gt;', page())
        self.assertTrue(post('/release/ready')['ok'])
        self.assertTrue(post('/release/acknowledge')['ok'])
        action = '/inventory/account/select'
        confirm = '/release/guide-complete'
        for path, kwargs in ((action, {}), (confirm, {'auth': ''}), (confirm, {'origin': 'http://example.org'})):
            # Windows can reset connections whose rejected body has not been read.
            with self.assertRaises(HTTPError) as caught:
                post(path, b'', **kwargs)
            with caught.exception as response:
                self.assertEqual(response.code, 403)
        with patch('release_lifecycle.atomic_json', side_effect=PermissionError()), self.assertRaises(HTTPError) as caught:
            post(confirm)
        with caught.exception as response:
            self.assertEqual(response.code, 500)
        self.assertIn(required, page())
        self.assertTrue(self.required())
        self.assertTrue(post(confirm)['ok'])
        self.assertTrue(post(confirm)['ok'])
        self.assertNotIn(required, page())
        self.assertFalse(self.required())
        self.assertEqual(post(action, b'{"account":"fixture"}'), {'selected': 'fixture'})


if __name__ == '__main__':
    unittest.main()
