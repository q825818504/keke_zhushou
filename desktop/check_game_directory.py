"""Read-only folder detection tests with temporary fixtures and the local desktop API."""
import json
import os
from pathlib import Path
import tempfile
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, Request

import game_directory as game


class GameDirectoryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.base = self.root / '中文 & Games' / 'Neverness To Everness'
        self.game = self.base.joinpath(*game.LAYOUT)
        self.game.mkdir(parents=True)
        (self.game / game.EXE).write_bytes(b'fixture only')
        self.locations = self.enterContext(patch.object(game, '_common_locations', return_value=[]))

    def test_exe_root_and_all_intermediate_levels(self):
        for path in [self.game / game.EXE, self.game, *self.game.parents[:len(game.LAYOUT)]]:
            with self.subTest(path=path):
                self.assertEqual(game.find_game_directories(f' "{path}" ', discover=False), [str(self.game)])
        self.locations.assert_not_called()

    def test_no_recursive_scan_or_filename_substitutes(self):
        other = self.root / 'launcher'
        other.mkdir()
        (other / 'HTGame.exe.old').touch()
        (other / 'HTGame.exe').mkdir()
        for path in (self.root, other, self.root / 'missing'):
            self.assertEqual(game.find_game_directories(str(path)), [])

    def test_discovery_recovers_after_previous_drive_disappears(self):
        self.locations.return_value = [str(self.base)]
        self.assertEqual(game.find_game_directories('old/moved/location'), [str(self.game)])

    def test_duplicated_paths_collapse_without_choosing_between_different_copies(self):
        second = self.root / '第二份'
        second.mkdir()
        (second / game.EXE).touch()
        self.locations.return_value = [str(self.game), str(self.base), str(second), str(second)]
        self.assertEqual(game.find_game_directories(), [str(self.game), str(second)])
        self.assertEqual(game.find_game_directories(str(second)), [str(second), str(self.game)])

    def test_folder_picker_never_falls_back_to_another_installation(self):
        self.locations.return_value = [str(self.base)]
        self.assertEqual(game.find_game_directories(str(self.root), discover=False), [])
        self.locations.assert_not_called()

    def test_invalid_input_rejected_before_checking_files(self):
        with patch.object(game, '_matching_folders') as check:
            for value in (42, 'relative', 'bad\0name', 'x'*1025, str(self.root/'..'/'missing')):
                with self.subTest(value=type(value)), self.assertRaises(ValueError):
                    game.find_game_directories(value, discover=False)
            check.assert_not_called()

    @unittest.skipUnless(os.name == 'nt', 'Windows path rules')
    def test_network_locations_and_device_names_are_ignored(self):
        with patch.object(game, '_local_drive', return_value=False), patch.object(game, '_matching_folders') as check:
            for value in (r'\\server\share', r'\\?\C:\Games', r'\\.\device', r'Z:\Games'):
                with self.assertRaises(ValueError):
                    game.find_game_directories(value, discover=False)
            check.assert_not_called()

    def test_detection_makes_no_changes(self):
        def snapshot():
            return {p.relative_to(self.root): (p.stat().st_mtime_ns, p.stat().st_size)
                    for p in self.root.rglob('*')}
        before = snapshot()
        self.assertEqual(game.find_game_directories(str(self.base)), [str(self.game)])
        self.assertEqual(snapshot(), before)

    def api(self):
        import runtime
        self.enterContext(patch.object(runtime, 'diagnostics'))
        (self.root / 'public-manifest.json').write_text('{"files":[]}', encoding='utf-8')
        server = runtime.public_server(self.root, 0, inventory=SimpleNamespace(status=lambda: {}))
        self.addCleanup(server.server_close)
        worker = threading.Thread(target=server.serve_forever, args=(0.025,), daemon=True)
        worker.start()
        self.addCleanup(worker.join, 2)
        self.addCleanup(server.shutdown)
        base = f'http://127.0.0.1:{server.server_port}'
        http = build_opener(ProxyHandler({}))
        with http.open(base + '/inventory/status', timeout=4) as result:
            token = json.load(result)['token']

        def post(action, directory='', origin=base, auth=token):
            body = b'' if directory is None else json.dumps({'directory':directory}, ensure_ascii=False).encode()
            headers = {'Content-Type':'application/json', 'Origin':origin, 'X-Keke-Inventory':auth}
            request = Request(base + '/inventory/game-directory/' + action, data=body, headers=headers)
            with http.open(request, timeout=4) as response:
                return json.load(response)
        return server, post

    def test_detection_in_normal_mode_does_not_need_a_component_manager(self):
        _, post = self.api()
        self.locations.return_value = [str(self.base)]
        self.assertEqual(post('detect'), {'directories':[str(self.game)]})

    def test_browse_and_cancel(self):
        server, post = self.api()
        server.pick_game_folder = Mock(side_effect=[None, (), (str(self.base),), str(self.game), (str(self.root),)])
        self.assertEqual(post('browse'), {'cancelled':True})
        self.assertEqual(post('browse'), {'cancelled':True})
        self.assertEqual(post('browse'), {'directories':[str(self.game)]})
        self.assertEqual(post('browse'), {'directories':[str(self.game)]})
        self.assertEqual(post('browse'), {'directories':[]})
        self.locations.assert_not_called()

    def test_missing_dialog_reports_manual_alternative(self):
        _, post = self.api()
        with self.assertRaises(HTTPError) as caught:
            post('browse')
        with caught.exception as response:
            self.assertEqual(response.code, 400)
            self.assertIn('粘贴', json.load(response)['error'])

    def test_foreign_origin_and_no_token_cannot_open_dialog_or_start_detection(self):
        server, post = self.api()
        server.pick_game_folder = Mock()
        for action in ('detect', 'browse'):
            for headers in ({'auth':''}, {'origin':'https://example.invalid'}):
                # Rejected requests are answered before reading the body. An unread
                # TCP payload can cause Windows to reset the socket before the 403.
                with self.assertRaises(HTTPError) as caught:
                    post(action, None, **headers)
                with caught.exception as response:
                    self.assertEqual(response.code, 403)
        self.locations.assert_not_called()
        server.pick_game_folder.assert_not_called()


if __name__ == '__main__':
    unittest.main()
