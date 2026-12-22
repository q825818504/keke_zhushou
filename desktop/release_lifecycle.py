"""Post-render housekeeping; only verified, owned release directories are removed."""
from pathlib import Path
import json
import re
import shutil
import os
import diagnostics
from update_protocol import atomic_json


def needs_user_guide(executable, app_data, update_data):
    """Decide once per Windows profile, before startup_check writes its version ledger."""
    current = Path(executable).resolve().parent
    active = current.parent.parent / 'active-version.json'
    if current.parent.name.lower() != 'app' or not active.is_file():
        return False  # Uninstalled builds, including release previews.

    marker = app_data / 'user-guide.json'
    try:
        saved = json.loads(marker.read_text(encoding='utf-8'))
        return saved not in ({'state': 'complete'}, {'state': 'existing'})
    except ValueError:
        return True  # A malformed record is not an acknowledgement.
    except FileNotFoundError:
        pass

    # Older online installers can install today's build on a clean PC. Their
    # active-version.json has no first_install flag. Both update channels wrote
    # their own ledgers before upgrading an existing client (v1.9 and earlier
    # directly under app_data). No WebView state or old app folders are needed.
    pointer = json.loads(active.read_text(encoding='utf-8'))
    existing = pointer.get('first_install') is False or any(
        (directory / name).is_file()
        for directory in (app_data, update_data)
        for name in ('highest-version.json', 'release-seen.json')
    )
    atomic_json(marker, {'state': 'existing' if existing else 'pending'})
    return not existing


def complete_user_guide(app_data):
    atomic_json(app_data / 'user-guide.json', {'state': 'complete'})


def cleanup_versions(executable, frozen=False):
    if not frozen:
        return
    current=Path(executable).resolve().parent
    app=current.parent; root=app.parent
    if app.name!='app' or current.name.startswith('.'):
        return
    from installer_entry import recognized_install
    if not recognized_install(root):
        return
    pointer=json.loads((root/'active-version.json').read_text(encoding='utf-8'))
    if (root/pointer['directory']).resolve()!=current:
        return
    helper=current/'_internal/update-helper.exe'
    if helper.is_file():
        try:
            temporary=root/'launcher-next.exe'
            shutil.copyfile(helper,temporary);os.replace(temporary,root/'KekeAssistant.exe')
            from installer_entry import shortcut
            shortcut(root)
            import ctypes
            buffer=ctypes.create_unicode_buffer(32768)
            ctypes.windll.shell32.SHGetFolderPathW(None,0,None,0,buffer)
            if buffer.value and (Path(buffer.value)/'可可助手.lnk').is_file():shortcut(root,desktop=True)
        except OSError:diagnostics.failure('启动入口图标更新未完成，下次启动重试')
    for folder in app.iterdir():
        if folder==current or not re.fullmatch(r'\d+\.\d+(?:\.\d+)?(?:-[0-9a-f]{8})?',folder.name):
            continue
        if folder.is_symlink() or folder.is_junction() or not folder.is_dir():
            continue
        if not (folder/'KekeAssistantApp.exe').is_file() or not (folder/'_internal/release-info.json').is_file():
            continue
        try:
            info=json.loads((folder/'_internal/release-info.json').read_text(encoding='utf-8'))
            if not folder.name.startswith(str(info['version'])):
                continue
            # Reject nested links too; never follow a junction into personal data.
            if any(p.is_symlink() or p.is_junction() for p in folder.rglob('*')):
                continue
            shutil.rmtree(folder)
            diagnostics.event('清理旧程序版本',version=info['version'])
        except (OSError,ValueError,KeyError):
            diagnostics.failure('旧程序目录清理未完成，将在下次启动重试')

def cleanup_config(root, current):
    root=Path(root).resolve(); current=Path(current).resolve()
    if current.parent!=root:
        return
    for entry in root.iterdir():
        if entry==current or entry.name=='current.json' or entry.is_symlink() or entry.is_junction():
            continue
        if not re.fullmatch(r'r\d+-[0-9a-f]{16}(?:-[0-9a-f]{8})?(?:\.zip)?',entry.name):
            continue
        try:
            if entry.is_file():entry.unlink()
            elif entry.is_dir() and not any(p.is_symlink() or p.is_junction() for p in entry.rglob('*')):shutil.rmtree(entry)
        except OSError:diagnostics.failure('旧配置缓存清理未完成')


def cleanup_assets(root, keep):
    """保留当前图片缓存，删除更早的 assets 目录与残留临时包。"""
    root=Path(root).resolve(); keep=Path(keep).resolve()
    if keep.parent!=root:
        return
    for entry in root.iterdir():
        if entry==keep or entry.is_symlink() or entry.is_junction():
            continue
        if not re.fullmatch(r'[0-9a-f]{16}|\.(?:stage|assets)-[0-9a-f]+(?:\.zip)?',entry.name):
            continue
        try:
            if entry.is_file():entry.unlink()
            elif entry.is_dir() and not any(p.is_symlink() or p.is_junction() for p in entry.rglob('*')):shutil.rmtree(entry)
        except OSError:diagnostics.failure('旧配置图片缓存清理未完成')

def release_status(public_root, app_data):
    try:
        notes=json.loads((Path(public_root)/'release-notes.json').read_text(encoding='utf-8'))
    except (OSError,ValueError):return {'version':None,'notes':'','show':False}
    try:seen_document=json.loads((Path(app_data)/'release-seen.json').read_text(encoding='utf-8'))
    except (OSError,ValueError):seen_document={}
    try:seen=seen_document['version']
    except KeyError:seen=None
    seen_revision=seen_document.get('revision',0)
    try:history=json.loads((Path(public_root)/'release-history.json').read_text(encoding='utf-8'))
    except (OSError,ValueError):history=[{'version':notes['version'],'notes':notes['notes']}]
    from cloud_notes import cached
    cloud=cached(app_data,notes['version'])
    if cloud:
        history=cloud
        notes['notes']=next(row['notes'] for row in cloud if row['version']==notes['version'])
    return {**notes,'history':history,'show':seen!=notes['version'] or seen_revision!=notes.get('revision',0)}

def acknowledge(public_root, app_data):
    notes=release_status(public_root,app_data)
    if notes['version']:atomic_json(Path(app_data)/'release-seen.json',{'version':notes['version'],'revision':notes.get('revision',0)})
