"""Standalone, offline startup report for players who still have an older assistant.

This entry point never runs the game, its plugins, the installer or the assistant.
Use the file picker, or --game-exe PATH --output NEW.json for an offline test.
"""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import platform
import re

import diagnostics
from native.components import ComponentManager
from native.runtime_check import timestamp_matches


TITLE = '可可助手 · 游戏启动检查'
_ENTRY = re.compile(
    r'^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d,\d{3}) (?:INFO|ERROR) (.{1,100}?) '
    r'(正式程序版本|进程启动|原生组件操作开始|原生组件操作完成|原生环境检测|原生读取、装备或组件操作失败)(?: (\{.*\}))?$')


def _timeline(logs, selected):
    """Extract only typed, allowlisted observations. Never copy a raw log line."""
    result = []
    pending = {}
    for suffix in ('.4', '.3', '.2', '.1', ''):
        path = logs / ('user.log' + suffix)
        if path.is_symlink():
            continue
        try:
            lines = diagnostics._read_log(path).splitlines()
        except OSError:
            continue
        for line in lines:
            match = _ENTRY.match(line)
            if not match:
                continue
            when, thread, label, payload = match.groups()
            if label == '进程启动':
                pending.clear()
                continue
            if label == '原生读取、装备或组件操作失败':
                request = pending.pop(thread, None)
                if request:
                    request['outcome'] = 'failed'
                continue
            if not payload:
                continue
            try:
                data = json.loads(payload)
            except (ValueError, RecursionError):
                continue
            if not isinstance(data, dict):
                continue
            item = {'local_time': when}
            if label == '正式程序版本':
                version = str(data.get('version', ''))
                if not re.fullmatch(r'\d{1,4}(?:\.\d{1,4}){1,3}', version):
                    continue
                item.update(event='assistant', version=version)
            elif label == '原生环境检测':
                files = data.get('files')
                if not isinstance(files, list):
                    continue
                host = next((r for r in files if isinstance(r, dict) and r.get('file') == 'd3d12.dll'), None)
                if not host:
                    continue
                item.update(event='disk_check')
                observed = str(host.get('observed_sha256', ''))
                if re.fullmatch('[a-fA-F0-9]{64}', observed):
                    item['host_sha256'] = observed.lower()
                elif host.get('state') == 'missing':
                    item['host_missing'] = True
            else:
                if data.get('action') not in ('deploy', 'remove'):
                    continue
                item.update(event=data['action'], stage='request' if label.endswith('开始') else 'complete')
                if item['stage'] == 'request':
                    pending[thread] = item
                else:
                    request = pending.pop(thread, None)
                    if request and request['event'] == item['event']:
                        request['outcome'] = 'completed'
                        if 'directory' in request:
                            item['directory'] = request['directory']
            if isinstance(data.get('deployment_ready'), bool):
                item['all_files_match'] = data['deployment_ready']
            directory = data.get('game_directory', data.get('requested_game_directory'))
            if isinstance(directory, str):
                if not directory:
                    item['directory'] = 'empty'
                elif '[用户]' not in directory:
                    raw = Path(directory.strip().strip('"'))
                    candidate = raw.parent if raw.name.lower() == 'htgame.exe' else raw
                    item['directory'] = 'selected' if candidate == selected else 'other'
            result.append(item)
    return result[-150:]


def collect(executable):
    executable = Path(executable)
    if executable.name.lower() != 'htgame.exe' or not executable.is_absolute():
        raise ValueError('请选择实际的 HTGame.exe 文件。')
    manager = ComponentManager(diagnostics.ROOT.parent / 'native-components')
    selected = manager._game_directory(str(executable))
    if selected != executable.parent.resolve():
        raise ValueError('请选择实际的 HTGame.exe 文件，不能用安装目录代替。')
    diagnostics.refresh_windows_events()
    state, crashes = diagnostics.game_crashes(selected)
    native = manager.compatibility_report(str(selected))
    for row in crashes:
        matches = timestamp_matches(row, native.get('game_d3d12'), native.get('system_d3d12'))
        if matches:
            row['timestamp_matches'] = matches
        try:
            row['local_time'] = datetime.fromisoformat(row['time'].replace('Z', '+00:00')).astimezone().isoformat()
        except (ValueError, OverflowError, OSError):
            pass
    return {'schema': 1, 'generated': datetime.now(timezone.utc).isoformat(),
            'generated_local': datetime.now().astimezone().isoformat(),
            'system': platform.platform(), 'architecture': platform.machine(),
            'native': native, 'event_query': state,
            'events': crashes, 'timeline': _timeline(diagnostics.ROOT, selected)}


def save(report, output):
    path = Path(output)
    if path.suffix.lower() != '.json':
        raise ValueError('请选择一个新的 JSON 文件名。')
    with path.open('x', encoding='utf-8') as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)


def summary(report):
    native = report['native']
    host = native.get('host', {})
    label = {'current': '与本工具核对的组件一致', 'previous': '匹配历史版本',
             'missing': '未发现', 'conflict': '其他文件'}.get(host.get('state'), '无法核对')
    count = str(len(report['events']))+' 条' if report['event_query']=='ok' else '查询失败'
    warnings = [row['file'] for row in native['runtime_libraries'] if row['state'] != 'ok']
    advice = ('若部署后闪退，请先退出游戏，在助手中点击「移除助手部署的组件」，再用原启动器测试。'
              if host.get('managed') else '请保留现有文件，不要手动删除或替换 DLL。')
    return (f'游戏目录 d3d12.dll　{label}\n近七天游戏崩溃记录　{count}\n'
            f'待核对的运行库　{"、".join(warnings) if warnings else "无"}\n\n{advice}')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--game-exe', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.game_exe or args.output:
        if not args.game_exe or not args.output:
            parser.error('同时指定 --game-exe 和 --output')
        save(collect(args.game_exe), args.output)
        return
    import tkinter as tk
    from tkinter import filedialog, messagebox
    root = tk.Tk()
    root.withdraw()
    try:
        if not messagebox.askokcancel(TITLE, '请选择游戏目录里的 HTGame.exe。\n\n'
                '只核对组件文件、运行库、部署记录及近期游戏崩溃。不会启动游戏、修改游戏文件或联网。'
                '报告不含完整日志、账号、截图和安装路径。', parent=root):
            return
        exe = filedialog.askopenfilename(title='选择 HTGame.exe', filetypes=[('异环游戏程序', 'HTGame.exe')], parent=root)
        if not exe:
            return
        report = collect(exe)
        if not messagebox.askyesno(TITLE, summary(report)+'\n\n是否保存检查报告？', parent=root):
            return
        name = '可可助手启动检查-'+datetime.now().strftime('%Y%m%d-%H%M%S')+'.json'
        output = filedialog.asksaveasfilename(parent=root, title='保存启动检查报告', initialfile=name,
            initialdir=str(Path.home()), defaultextension='.json', filetypes=[('JSON 报告', '*.json')])
        if output:
            save(report, output)
            messagebox.showinfo(TITLE, '已保存报告，可手动发送给开发者。\n'+output, parent=root)
    except FileExistsError:
        messagebox.showerror(TITLE, '文件已存在，未覆盖。请重新检查并另选文件名。', parent=root)
    except (ValueError, OSError) as error:
        messagebox.showerror(TITLE, str(error), parent=root)
    finally:
        root.destroy()


if __name__ == '__main__':
    main()
