"""Read the VC++ runtime files on disk. Never load a DLL from a game directory."""
from pathlib import Path
import os


# The pinned x64 host and four plugins use the 14.44 linker. Check the direct
# imports (including Combat's atomic waits) against the bundle in check_compat_16.
TOOLSET = (14, 44)
RUNTIME_IMPORTS = {
    'vcruntime140.dll': (b'_CxxThrowException',),
    'vcruntime140_1.dll': (b'__CxxFrameHandler4',),
    'msvcp140.dll': (b'_Mtx_lock',),
    'msvcp140_atomic_wait.dll': (b'__std_atomic_notify_all_direct', b'__std_atomic_wait_direct'),
}


def _version(pe):
    info = getattr(pe, 'VS_FIXEDFILEINFO', None)
    if not info:
        return None
    ms, ls = info[0].FileVersionMS, info[0].FileVersionLS
    return (ms >> 16, ms & 65535, ls >> 16, ls & 65535)


def system_folder():
    return Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32'


def d3d12_metadata(folder):
    """Compare with the WER module timestamp even if only an unloaded name survives."""
    import pefile
    path = folder / 'd3d12.dll'
    try:
        if not path.is_file() or path.is_symlink() or path.stat().st_size > 16 * 1024**2:
            return None
        with pefile.PE(str(path), fast_load=True) as pe:
            pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_RESOURCE']])
            version = _version(pe)
            return {'timestamp': f'{pe.FILE_HEADER.TimeDateStamp:08x}',
                    'version': '.'.join(map(str, version)) if version else None}
    except (OSError, pefile.PEFormatError, ValueError, IndexError, OverflowError):
        return None


def timestamp_matches(row, game, system):
    """WER may lose the path after unload. A timestamp is not a file identity."""
    if row.get('module','').lower() not in ('d3d12.dll','d3d12.dll_unloaded'):
        return []
    try:
        stamp = int(row.get('module_timestamp',''), 16)
    except (TypeError, ValueError):
        return []
    if stamp in (0, 0xffffffff):
        return []
    return [key for key, info in (('game', game), ('system', system))
            if info and info['timestamp'] == f'{stamp:08x}']


def _runtime_file(path, required):
    if not path.is_file():
        return {'state': 'missing'}
    if path.is_symlink() or path.stat().st_size > 8 * 1024 * 1024:
        return {'state': 'unverified'}
    import pefile
    try:
        with pefile.PE(str(path), fast_load=True) as pe:
            if pe.FILE_HEADER.Machine != 0x8664 or not pe.is_dll():
                return {'state': 'wrong_architecture'}
            pe.parse_data_directories(directories=[
                pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_EXPORT'],
                pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_RESOURCE'],
            ])
            exports = getattr(pe, 'DIRECTORY_ENTRY_EXPORT', None)
            if not exports or not set(required).issubset(s.name for s in exports.symbols):
                return {'state': 'missing_exports'}
            version = _version(pe)
            if not version:
                return {'state': 'unverified'}
            return {'state': 'older' if version[:2] < TOOLSET else 'ok',
                    'version': '.'.join(map(str, version))}
    except pefile.PEFormatError:
        return {'state': 'invalid'}


def _probe(path, required):
    try:
        return _runtime_file(path, required)
    except (OSError, ValueError, IndexError, OverflowError):
        return {'state': 'unverified'}


def runtime_libraries(game=None):
    """The EXE folder is a candidate, not proof of what a process actually loaded."""
    if os.name != 'nt':
        return []
    system = system_folder()
    rows = []
    for name, required in RUNTIME_IMPORTS.items():
        installed = _probe(system / name, required)
        row = {'file': name, 'system': installed, 'source': 'system'}
        candidate = installed
        if game is not None:
            local = _probe(game / name, required)
            if local['state'] != 'missing':
                row.update(game=local, source='game')
                candidate = local
        row.update(present=candidate['state'] != 'missing', **candidate)
        rows.append(row)
    return rows


def runtime_issues(rows):
    issues = []
    for source in ('system', 'game'):
        for state, label in (('missing', '缺少'), ('wrong_architecture', '架构不匹配'),
                             ('invalid', '格式无效'), ('missing_exports', '缺少所需函数'),
                             ('older', '版本低于组件构建工具版本 14.44'), ('unverified', '无法核验')):
            names = [r['file'] for r in rows if r['source'] == source and r['state'] == state]
            if names:
                location = '游戏目录' if source == 'game' else '系统'
                remedy = ('请用原启动器校验游戏文件，不要手动替换 DLL' if source == 'game'
                          else '请安装或修复微软 VC++ x64 运行库')
                issues.append(f'{location} VC++ 运行库{label}：{", ".join(names)}。{remedy}。')
    return issues


def deployment_blockers(rows):
    # A linker version is a compatibility signal, not evidence that a particular
    # build will crash. Only refuse a known missing or incompatible dependency.
    return runtime_issues([r for r in rows if r['state'] in
                           ('missing', 'wrong_architecture', 'invalid', 'missing_exports')])
