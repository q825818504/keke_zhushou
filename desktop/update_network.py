"""Bounded retries for public GETs and messages shared by both Windows dialogs."""
import errno
from http.client import IncompleteRead, RemoteDisconnected
import json
import logging
import socket
import ssl
import time
from urllib.error import HTTPError, URLError
from zipfile import BadZipFile

from cryptography.exceptions import InvalidSignature


class IncompleteDownload(ValueError):
    """The response ended before its declared byte count."""


class UnexpectedResponse(ValueError):
    """A download endpoint returned a web page or invalid public API data."""


class TransferError(OSError):
    """A user-facing transport failure. Never include a raw URL or query string."""


def _reason(error):
    while isinstance(error, URLError) and not isinstance(error, HTTPError):
        error = error.reason
    return error


def _proxy_login(error):
    # HTTPS CONNECT failures are wrapped as OSError instead of HTTPError.
    reason = _reason(error)
    return ((isinstance(reason, HTTPError) and reason.code == 407)
            or str(reason).startswith('Tunnel connection failed: 407'))


def _network_problem(error):
    """Return a short reason and action. None means do not retry this operation."""
    err = _reason(error)
    if isinstance(err, ssl.SSLCertVerificationError) or _proxy_login(error):
        return None
    if isinstance(err, HTTPError):
        if err.code == 429:
            return '请求过于频繁（HTTP 429）', '请稍等几分钟后重试。'
        if err.code in (403, 404, 410):
            return f'下载地址暂不可用（HTTP {err.code}）', '请稍后重试。如果持续失败，请向维护者反馈。'
        if err.code == 408 or 500 <= err.code < 600:
            return f'更新服务暂时无响应（HTTP {err.code}）', '请稍后重试。'
        return None
    if isinstance(err, UnexpectedResponse):
        return '下载地址未返回所需文件', '请先在浏览器完成网络登录，或换个网络重试。'
    if isinstance(err, (IncompleteRead, IncompleteDownload)):
        return '下载中断，文件不完整', '请检查网络连接后重试。'
    if isinstance(err, RemoteDisconnected):
        return '服务器提前断开连接', '请稍后重试，或换用手机热点。'
    code = getattr(err, 'winerror', None) or getattr(err, 'errno', None)
    if isinstance(err, socket.gaierror) or code in (11001, 11002, 11004):
        return '无法解析更新服务器地址', '请检查网络和 DNS 设置，或换用手机热点。'
    if code == 10054 or isinstance(err, ConnectionResetError) or 'WinError 10054' in str(err):
        return '连接被重置（10054）', '请检查代理或加速器设置，或换用手机热点后重试。'
    if isinstance(err, TimeoutError) or code in (10060, errno.ETIMEDOUT):
        return '连接或下载超时', '请检查网络速度，或换个网络重试。'
    if isinstance(err, ssl.SSLError):
        return '无法建立安全连接', '请检查系统时间和代理设置，或换个网络重试。'
    if (isinstance(error, URLError) or isinstance(err, ConnectionError)
            or code in (10050, 10051, 10053, 10061, 10064, 10065,
                        errno.ENETDOWN, errno.ENETUNREACH, errno.EHOSTUNREACH)):
        return '无法连接更新服务器', '请检查网络和系统代理，或换用手机热点。'
    return None


def friendly_error(error):
    """Render a short, actionable message. Technical details stay in the log."""
    if isinstance(error, TransferError):
        return str(error)
    if isinstance(_reason(error), ssl.SSLCertVerificationError):
        return '服务器证书验证失败，已停止下载。请检查系统日期、时间和代理设置。'
    if _proxy_login(error):
        return '代理要求登录（HTTP 407）。请检查系统代理设置。'
    problem = _network_problem(error)
    if problem:
        return '。'.join(problem)
    if isinstance(error, HTTPError):
        return f'更新服务器拒绝请求（HTTP {error.code}）。请联系维护者。'
    if isinstance(error, InvalidSignature):
        return '更新清单签名无效，已停止更新。请使用官方安装器，或联系维护者。'
    if isinstance(error, BadZipFile):
        return '更新包无法解压。请重新下载，若仍失败请联系维护者。'
    if isinstance(error, PermissionError):
        return '无法写入安装文件。请关闭占用文件的程序，确认目录可写后重试。'
    if getattr(error, 'errno', None) == errno.ENOSPC or getattr(error, 'winerror', None) in (39, 112):
        return '磁盘空间不足。请释放空间或选择其他安装位置。'
    if isinstance(error, (json.JSONDecodeError, UnicodeError, KeyError)):
        return '更新信息不完整或格式有误。请重新检查版本，若仍失败请联系维护者。'
    if isinstance(error, (ValueError, RuntimeError)) and str(error):
        # The installer and verification layers already provide Chinese reasons.
        return str(error)
    return '操作未完成。请重试，若仍失败请将安装或更新日志发给维护者。'


def try_sources(task, sources, progress=None):
    """Each (display name, callable) is one attempt, including any body reads.

    Retry transport failures only. Signature, hash, URL policy and disk errors
    must propagate without triggering a fresh request.
    """
    if not sources:
        raise ValueError('未配置下载线路')
    failed = set()
    attempts = 0
    previous = None
    for name, read in sources:
        if name in failed:
            continue
        if previous:
            delay = 1 if attempts == 1 else 2
            if progress:
                progress(f'{previous}。{delay} 秒后自动重试（{attempts+1}/{len(sources)}）· {name}')
            time.sleep(delay)
            if progress:
                progress(f'正在{task}（{attempts+1}/{len(sources)}）· {name}')
        attempts += 1
        try:
            return read()
        except (OSError, IncompleteRead, IncompleteDownload, UnexpectedResponse) as error:
            problem = _network_problem(error)
            if isinstance(error, HTTPError):
                if error.code in (403, 404, 410, 429):
                    failed.add(name)  # Don't keep hitting a missing or rate-limited endpoint.
                error.close()
            if problem is None:
                raise
            previous, advice = problem
            logging.getLogger('keke').info('%s · %s · %d/%d · %s', task, name, attempts, len(sources), previous)
    raise TransferError(f'{task}失败（已尝试 {attempts} 次）\n{previous}。{advice}')
