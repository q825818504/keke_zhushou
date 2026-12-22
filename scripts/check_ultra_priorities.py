"""Exercise Ultra's saved settings using temporary installation and account directories."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'desktop'))
from inventory.service import InventoryService
from inventory.ultra_priorities import software_root
from release_lifecycle import cleanup_versions


class UltraTests(unittest.TestCase):
    uid = '123456789012'
    values = {'main': {'攻击力百分比': 4, '暴击率': 5}, 'sub': {'攻击力': 1, '暴击伤害': 3}}

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / '可可助手'
        self.root.mkdir()
        self.exe = self.root / 'KekeAssistant.exe'
        self.exe.touch()
        self.data = self.root.parent / 'user-data'
        self.service = InventoryService(self.data, software_root=software_root(self.exe, True))
        self.account = self.service.accounts.resolve_uid(self.uid)['account']
        self.store = self.service.ultra
        self.file = self.root / 'Ultra' / (self.uid + '.json')

    def save(self):
        return self.store.save(self.account, self.uid, 1046, self.values)

    def test_upgrade(self):
        def install(version):
            app = self.root / 'app' / version
            (app / '_internal').mkdir(parents=True)
            (app / '_internal/release-info.json').write_text(json.dumps({'version':version}))
            (self.root / 'active-version.json').write_text(json.dumps({'directory':'app/' + version}))
            exe = app / 'KekeAssistantApp.exe'
            exe.touch()
            return exe

        (self.root / 'installation.json').write_text(json.dumps({'product':'koko-assistant','root':str(self.root)}))
        v1 = install('1.15')
        self.assertEqual(software_root(v1, True), self.root)
        self.assertEqual(self.store.load(self.uid), {})
        self.assertFalse(self.file.exists(), 'reading a blank profile must not create a file')
        self.assertEqual(self.save()['file'], str(self.file))
        before = self.file.read_bytes()
        v2 = install('1.16')
        cleanup_versions(v2, True)
        self.assertFalse(v1.exists())
        next_service = InventoryService(self.data, software_root=software_root(v2, True))
        self.assertEqual(next_service.ultra.load(self.uid), {'1046':self.values})
        self.assertEqual(self.file.read_bytes(), before)

    def test_isolation_and_clear(self):
        uid2 = '987654321098'
        account2 = self.service.accounts.resolve_uid(uid2)['account']
        self.save()
        with self.assertRaises(ValueError):
            self.store.save(self.account, uid2, 1046, self.values)
        self.assertEqual(self.store.load(uid2), {})
        self.store.save(account2, uid2, 1046, self.values)
        self.store.save(self.account, self.uid, 1052, self.values)
        self.store.save(self.account, self.uid, 1046, {'main':{}, 'sub':{}})
        self.assertEqual(self.store.load(self.uid), {'1052':self.values})
        self.service.delete_account(self.account, self.uid)
        self.assertFalse(self.file.exists())
        self.assertEqual(self.store.load(uid2), {'1046':self.values})

    def test_failed_write_preserves_file(self):
        self.save()
        saved = self.file.read_bytes()
        with patch('update_protocol.os.replace', side_effect=PermissionError), self.assertRaisesRegex(ValueError, '未保存'):
            self.store.save(self.account, self.uid, 1046, {'main':{}, 'sub':{}})
        self.assertEqual(self.file.read_bytes(), saved)
        self.assertEqual(list(self.file.parent.iterdir()), [self.file])
        for level in [True, 0, 6, 2.2, '3', None]:
            with self.assertRaises(ValueError):
                self.store.save(self.account, self.uid, 1046, {'main':{'攻击力':level}, 'sub':{}})
        self.assertEqual(self.file.read_bytes(), saved)

    def test_invalid_file_not_overwritten(self):
        self.save()
        for data in ['{', '{"schema_version": 2}', '{"schema_version":1,"account_uid":"987654321098","roles":{}}']:
            self.file.write_text(data, encoding='utf-8')
            with self.assertRaisesRegex(ValueError, '原文件已保留'):
                self.save()
            self.assertEqual(self.file.read_text(encoding='utf-8'), data)


if __name__ == '__main__':
    unittest.main()
