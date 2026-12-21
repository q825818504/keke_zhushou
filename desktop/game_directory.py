"""Find local game folders by filename without starting the game or changing files."""
from pathlib import Path
import os
import re


EXE = 'HTGame.exe'
LAYOUT = ('Client', 'WindowsNoEditor', 'HT', 'Binaries', 'Win64')
GAME_NAMES = ('Neverness To Everness', '异环', 'NTE')


def _local_path(value):
    if not isinstance(value, str) or len(value) > 1024 or any(ord(c) < 32 for c in value):
        return None
    path = Path(value.strip().strip('"'))
    if not path.is_absolute() or '..' in path.parts:
        return None
    if os.name == 'nt':
        # Exclude UNC, device names and mapped network drives before any filesystem calls.
        if not re.fullmatch('[A-Za-z]:', path.drive) or ':' in str(path)[2:]:
            return None
        if not _local_drive(path.anchor):
            return None
    return path


def _local_drive(root):
    from ctypes import windll
    return windll.kernel32.GetDriveTypeW(root) in (2, 3)  # removable or fixed


def _installed_locations():
    """Check Windows installation records. Only use paths belonging to this title."""
    import winreg
    uninstall = r'SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall'
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        for view in (winreg.KEY_WOW64_64KEY, winreg.KEY_WOW64_32KEY):
            access = winreg.KEY_READ | view
            try:
                with winreg.OpenKey(hive, uninstall, 0, access) as apps:
                    for i in range(winreg.QueryInfoKey(apps)[0]):
                        try:
                            with winreg.OpenKey(apps, winreg.EnumKey(apps, i), 0, access) as app:
                                name = winreg.QueryValueEx(app, 'DisplayName')[0]
                                if not isinstance(name, str) or not re.search(
                                        r'异环|異環|Neverness\s+To\s+Everness|\bNTE\b', name, re.I):
                                    continue
                                yield winreg.QueryValueEx(app, 'InstallLocation')[0]
                        except OSError:
                            continue
            except OSError:
                continue


def _common_locations():
    if os.name != 'nt':
        return
    from ctypes import windll
    yield from _installed_locations()
    drives = windll.kernel32.GetLogicalDrives()
    for i in range(26):
        if not drives & (1 << i):
            continue
        drive = chr(65 + i) + ':\\'
        if windll.kernel32.GetDriveTypeW(drive) != 3:
            continue
        for group in ('', 'Games', 'Game', '游戏', 'Program Files', 'Program Files (x86)',
                      'SteamLibrary/steamapps/common', 'Program Files (x86)/Steam/steamapps/common'):
            for name in GAME_NAMES:
                yield str(Path(drive) / group / name)


def _matching_folders(path):
    if path.name.casefold() == EXE.casefold():
        path = path.parent
    try:
        if not path.is_dir():
            return
    except (OSError, ValueError):
        return
    # Support the installation root, an intermediate folder, Win64, and the EXE itself.
    for i in range(len(LAYOUT), -1, -1):
        folder = path.joinpath(*LAYOUT[i:])
        try:
            if (folder / EXE).is_file():
                yield folder.resolve(strict=True)
        except (OSError, RuntimeError, ValueError):
            continue


def find_game_directories(directory='', *, discover=True):
    """Return verified matches only. A folder picked by the user stays scoped to that folder."""
    if not isinstance(directory, str) or len(directory) > 1024:
        raise ValueError('游戏目录格式无效，请重新选择文件夹。')
    paths = []
    if directory.strip():
        selected = _local_path(directory)
        if selected is not None:
            paths.append(selected)
        elif not discover:
            raise ValueError('请填写本机完整的游戏目录，或点击「浏览」选择文件夹。')
    if discover:
        paths.extend(filter(None, map(_local_path, _common_locations())))
    matches = {}
    for path in dict.fromkeys(paths):
        for folder in _matching_folders(path):
            matches.setdefault(os.path.normcase(str(folder)), str(folder))
    return list(matches.values())
