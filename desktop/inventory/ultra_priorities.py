"""User-authored Ultra priorities live outside app/<version> and the public catalog."""
import json
from pathlib import Path

from .accounts import validate_uid


def software_root(executable, frozen):
    if not frozen:
        return Path(__file__).resolve().parents[2]
    exe = Path(executable).resolve()
    # Installed releases run from app/<version>/KekeAssistantApp.exe. A standalone
    # KekeAssistant.exe must use its own folder, never PyInstaller's temp folder.
    if exe.name.lower() == 'kekeassistantapp.exe' and exe.parent.parent.name.lower() == 'app':
        return exe.parents[2]
    return exe.parent


def validate_settings(settings):
    if not isinstance(settings, dict) or set(settings) != {'main', 'sub'}:
        raise ValueError('Ultra 主、副属性配置格式无效')
    for group in settings.values():
        if not isinstance(group, dict) or len(group) > 64:
            raise ValueError('Ultra 属性列表无效')
        for name, level in group.items():
            if (not isinstance(name, str) or not name.strip() or len(name) > 64
                    or type(level) is not int or not 1 <= level <= 5):
                raise ValueError('Ultra 属性名称或优先级无效，请使用 P1 到 P5')


class UltraPriorities:
    def __init__(self, inventory, root):
        self.inventory = inventory
        self.directory = Path(root).resolve() / 'Ultra'

    def path_for(self, uid):
        path = self.directory / (validate_uid(uid) + '.json')
        if path.is_symlink() or path.resolve().parent != self.directory:
            raise ValueError('Ultra 配置路径无效，请检查软件目录下的 Ultra 文件夹')
        return path

    def load(self, uid):
        path = self.path_for(uid)
        try:
            if path.stat().st_size > 2 * 1024 * 1024:
                raise ValueError('文件过大')
            doc = json.loads(path.read_text(encoding='utf-8-sig'))
            if (not isinstance(doc, dict) or doc.get('schema_version') != 1
                    or doc.get('account_uid') != uid or not isinstance(doc.get('roles'), dict)):
                raise ValueError('配置版本或 UID 不匹配')
            for role, settings in doc['roles'].items():
                if not role.isdecimal() or len(role) > 20:
                    raise ValueError('角色编号无效')
                validate_settings(settings)
            return doc['roles']
        except FileNotFoundError:
            return {}
        except (ValueError, OSError, RecursionError) as error:
            raise ValueError(f'无法读取 Ultra 配置，原文件已保留。请检查 {path}') from error

    def save(self, account, uid, character_id, settings):
        if type(character_id) is not int or not 0 < character_id < 10**20:
            raise ValueError('角色编号无效')
        validate_settings(settings)
        with self.inventory.lock:
            if uid != self.inventory.require_account_uid(account):
                raise ValueError('账号 UID 已变化，请刷新后再保存优先级')
            roles = self.load(uid)
            if settings['main'] or settings['sub']:
                roles[str(character_id)] = settings
            else:
                roles.pop(str(character_id), None)
            path = self.path_for(uid)
            try:
                from update_protocol import atomic_json
                atomic_json(path, {'schema_version': 1, 'account_uid': uid, 'roles': roles})
            except OSError as error:
                raise ValueError(f'优先级未保存，请检查写入权限和磁盘空间。配置文件位于 {path}') from error
            return {'roles': roles, 'file': str(path)}
