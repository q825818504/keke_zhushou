"""Read the logged-in account UID from the 1.6 host's local record.

The 1.6 adapter host publishes m_nRoleId to keke_uid.txt beside HTGame.exe
together with the HTGame process id and a Windows FILETIME timestamp. This
module only validates that local record; it never reads game process memory.
"""
from __future__ import annotations

import ctypes
from ctypes import wintypes
import os
from pathlib import Path
import re
import time

from ..accounts import validate_uid

RECORD_NAME = "keke_uid.txt"
MAX_RECORD_BYTES = 4096
MAX_UID_AGE_SECONDS = 15
_FUTURE_TOLERANCE_SECONDS = 2
_FILETIME_EPOCH = 116444736000000000
_FILETIME_TICKS = 10_000_000
_RECORD_PATTERN = re.compile(
    r"uid=(?P<uid>[0-9]{8,20}) pid=(?P<pid>[0-9a-f]{1,8}) ft=(?P<ft>[0-9a-f]{16})\Z"
)


class _InvalidRecord(ValueError):
    def __init__(self, message, retryable=False):
        super().__init__(message)
        self.retryable = retryable


def _filetime_now():
    return time.time_ns() // 100 + _FILETIME_EPOCH


def _configured_directory(directory):
    if not isinstance(directory, (str, os.PathLike)):
        return None
    try:
        text = os.fspath(directory)
    except TypeError:
        return None
    if not isinstance(text, str):
        return None
    text = text.strip().strip('"').strip("'")
    if not text or len(text) > 1024:
        return None
    try:
        root = Path(text).expanduser().resolve()
    except (OSError, RuntimeError, ValueError):
        return None
    if root.name.lower() == "htgame.exe":
        root = root.parent
    return root if (root / "HTGame.exe").is_file() else None


def _process_directory(pid):
    if os.name != "nt":
        return None
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.QueryFullProcessImageNameW.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)
    ]
    kernel.QueryFullProcessImageNameW.restype = wintypes.BOOL
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.CloseHandle.restype = wintypes.BOOL
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        return None
    try:
        buffer = ctypes.create_unicode_buffer(32768)
        size = wintypes.DWORD(len(buffer))
        if not kernel.QueryFullProcessImageNameW(handle, 0, buffer, ctypes.byref(size)):
            return None
        image = Path(buffer.value)
        if image.name.lower() != "htgame.exe" or not image.parent.is_dir():
            return None
        return image.parent
    finally:
        kernel.CloseHandle(handle)


def parse_record(data, pid, now_filetime):
    """Validate one host record and return (uid, age_seconds)."""
    if len(data) > MAX_RECORD_BYTES:
        raise _InvalidRecord("文件超过大小限制")
    try:
        text = data.decode("ascii")
    except UnicodeDecodeError:
        raise _InvalidRecord("文件包含非 ASCII 内容", retryable=True) from None
    if text.endswith("\r\n"):
        text = text[:-2]
    elif text.endswith("\n"):
        text = text[:-1]
    if not text:
        raise _InvalidRecord("文件为空", retryable=True)
    if "\n" in text or "\r" in text:
        raise _InvalidRecord("文件包含多余行")
    match = _RECORD_PATTERN.fullmatch(text)
    if match is None:
        raise _InvalidRecord("格式无效", retryable=True)
    recorded_pid = int(match.group("pid"), 16)
    if recorded_pid != pid:
        raise _InvalidRecord("记录不属于当前游戏进程")
    try:
        uid = validate_uid(match.group("uid"))
    except ValueError:
        raise _InvalidRecord("UID 字段无效") from None
    recorded_filetime = int(match.group("ft"), 16)
    delta = now_filetime - recorded_filetime
    if delta < -_FUTURE_TOLERANCE_SECONDS * _FILETIME_TICKS:
        raise _InvalidRecord("记录时间晚于当前时间")
    age = max(0, delta) / _FILETIME_TICKS
    if age > MAX_UID_AGE_SECONDS:
        raise _InvalidRecord("记录已过期")
    return uid, age


def _read_record(path):
    if path.is_symlink() or not path.is_file():
        raise FileNotFoundError
    with path.open("rb") as stream:
        return stream.read(MAX_RECORD_BYTES + 1)


def read_uid(pid, directory=None):
    if type(pid) is not int or not 0 < pid <= 0xFFFFFFFF:
        raise ValueError("游戏进程无效")
    root = _process_directory(pid) or _configured_directory(directory)
    if root is None:
        raise RuntimeError("无法定位当前游戏目录；请先在“读取数据”页检测游戏目录并确认游戏已启动。")
    path = root / RECORD_NAME
    last_error = None
    for attempt in range(3):
        try:
            data = _read_record(path)
        except FileNotFoundError:
            raise RuntimeError(
                "未找到当前游戏宿主发布的 UID 记录（keke_uid.txt）；请确认已部署 1.6 适配组件、"
                "从原游戏启动器启动并登录账号。"
            ) from None
        except OSError as error:
            raise RuntimeError(f"无法读取 UID 发布记录：{error.strerror or '文件访问失败'}") from None
        try:
            uid, age = parse_record(data, pid, _filetime_now())
        except _InvalidRecord as error:
            last_error = error
            if not error.retryable or attempt == 2:
                break
            time.sleep(0.03)
            continue
        try:
            import diagnostics
            diagnostics.event("UID发布记录校验通过", pid=pid, age_ms=int(age * 1000), path=str(path))
        except Exception:
            pass
        return uid
    raise RuntimeError(
        f"UID 发布记录校验失败：{last_error}。请保持游戏运行后重试；若仍失败请重新部署组件。"
    ) from None
