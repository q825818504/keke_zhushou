"""Signed release data, restricted downloads and transactional extraction."""
from pathlib import Path, PurePosixPath
import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import stat
import urllib.request
from urllib.parse import urlsplit
import zipfile
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from update_network import IncompleteDownload, TransferError, UnexpectedResponse, try_sources

PRODUCT = 'koko-assistant'
REPOSITORY = 'Alime17/koko-assistant-update'
# 1.9 and older keep using channels/*.json with their original verification key.
CHANNEL_PATH = 'channels/v2'
RAW = f'https://gitee.com/{REPOSITORY}/raw/main/'
CHANNEL = RAW + CHANNEL_PATH + '/'
API = f'https://api.gitee.com/api/v5/repos/{REPOSITORY}'
RELEASES = f'https://gitee.com/{REPOSITORY}/releases/download/'
# Enable only after the public project serves the same signed manifests and parts.
# Deployment does not depend on a GitHub account or any client-side credentials.
GITHUB_MIRROR = False
MIRROR_RAW = 'https://raw.githubusercontent.com/q825818504/keke_zhushou/main/'
MIRROR_RELEASES = 'https://github.com/q825818504/keke_zhushou/releases/download/'
MANIFEST_PATH = re.compile(re.escape(CHANNEL_PATH) + r'/(?:app|config)-latest\.json')
NOTES_PATH = re.compile(r'notes/(?:index\.json|v\d+\.\d+(?:\.\d+)?\.md)')
ASSET_PATH = re.compile(r'(?:v\d+\.\d+(?:\.\d+)?|config-r\d+)/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.part')
HOSTS = {'gitee.com', 'foruda.gitee.com', 'api.gitee.com', 'raw.giteeusercontent.com'}
# 第三方运行库（WebView2/VC++）允许直连微软官方源，避免把 220 MB 塞进 Gitee 附件配额。
# 清单本身有 Ed25519 签名且钉死 sha256，域名白名单只负责挡住“清单里的 URL 被重定向到别处”。
TRUSTED_HOST_SUFFIXES = ('.microsoft.com',)
DIRECT_HOSTS = {'aka.ms', 'go.microsoft.com'}
BINDINGS = {'characterKnowledge', 'characterOverrides', 'arcDriveKnowledge', 'skyCurtainKnowledge',
            'driverBlockKnowledge', 'teamTemplateKnowledge', 'teamGuideOverrides', 'esperCycleKnowledge'}


def version(value):
    if not isinstance(value, str) or not re.fullmatch(r'[0-9]+\.[0-9]+(?:\.[0-9]+)?', value):
        raise ValueError('版本号格式无效')
    values = tuple(map(int, value.split('.')))
    return values + (0,) * (3-len(values))


def digest(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def checked_hash(value):
    if not isinstance(value,str) or not re.fullmatch(r'[0-9a-f]{64}',value):
        raise ValueError('下载校验码格式无效')
    return value


def atomic_json(path, value):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.' + secrets.token_hex(8) + '.tmp')
    try:
        temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def checked_url(url, *, asset_redirect=False):
    if not isinstance(url, str) or '\\' in url or any(ord(c) < 33 for c in url):
        raise ValueError('更新下载地址不受信任')
    value = urlsplit(url)
    host = value.hostname or ''
    trusted = host in HOSTS or host in DIRECT_HOSTS or any(
        host.endswith(suffix) and len(host) > len(suffix) for suffix in TRUSTED_HOST_SUFFIXES)
    if GITHUB_MIRROR:
        if url.startswith(MIRROR_RAW):
            trusted = MANIFEST_PATH.fullmatch(url[len(MIRROR_RAW):])
        elif url.startswith(MIRROR_RELEASES):
            trusted = ASSET_PATH.fullmatch(url[len(MIRROR_RELEASES):])
        elif asset_redirect and host == 'release-assets.githubusercontent.com':
            trusted = True
    if value.scheme != 'https' or not trusted or value.username is not None or value.password is not None or value.port not in (None, 443):
        raise ValueError('更新下载地址不受信任')
    return url


class RestrictedRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # The GitHub asset CDN is allowed only as a redirect from our mirror.
        checked_url(newurl, asset_redirect=req.full_url.startswith(MIRROR_RELEASES))
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def open_url(url):
    request = urllib.request.Request(checked_url(url), headers={'User-Agent':'KokoAssistant/1.0', 'Cache-Control':'no-cache'})
    path = urlsplit(url).path
    # Short timeouts for small metadata requests. Keep the longer idle timeout
    # for each response read during a large download.
    timeout = 25
    if '/notes/' in path:
        timeout = 4
    elif path.endswith('.json') or (url.startswith(API + '/') and not path.endswith('/download')):
        timeout = 8
    return urllib.request.build_opener(RestrictedRedirect()).open(request, timeout=timeout)


def _small_response(url, limit):
    with open_url(url) as response:
        size = response.headers.get('Content-Length') if hasattr(response, 'headers') else None
        data = response.read(limit+1)
    if len(data) > limit:
        raise ValueError('更新信息超过大小限制')
    if isinstance(size, str) and size.isdecimal() and len(data) < int(size):
        raise IncompleteDownload()
    if not data.strip() or data.lstrip().lower().startswith((b'<!doctype html', b'<html')):
        raise UnexpectedResponse()
    return data


def _response_json(data):
    try:
        return json.loads(data)
    except (UnicodeError, json.JSONDecodeError) as error:
        raise UnexpectedResponse() from error


def _api_json(path, limit=512*1024):
    return _response_json(_small_response(API + path, limit))


def _repository_bytes(path, limit):
    # The contents API returns base64 JSON, not the signed envelope itself.
    info = _api_json('/contents/' + path + '?ref=main', 2*limit + 8192)
    if (not isinstance(info, dict) or info.get('encoding') != 'base64'
            or info.get('path') != path or not isinstance(info.get('content'), str)):
        raise UnexpectedResponse()
    try:
        data = base64.b64decode(''.join(info['content'].split()), validate=True)
    except ValueError as error:
        raise UnexpectedResponse() from error
    if len(data) > limit:
        raise ValueError('更新信息超过大小限制')
    if not data or info.get('size') != len(data):
        raise IncompleteDownload()
    return data


def read_public_file(url, limit, task, progress=None, *, optional=False, decode=None):
    checked_url(url)
    primary = ('主线路', lambda: _small_response(url, limit))
    sources = [primary]
    path = url.removeprefix(RAW)
    if url.startswith(RAW) and (MANIFEST_PATH.fullmatch(path) or NOTES_PATH.fullmatch(path)):
        sources.append(('备用线路', lambda: _repository_bytes(path, limit)))
        if not optional:
            direct = f'https://raw.giteeusercontent.com/{REPOSITORY}/raw/main/' + path
            sources.append(('GitHub 镜像', lambda: _small_response(MIRROR_RAW + path, limit))
                           if GITHUB_MIRROR else ('文件直连', lambda: _small_response(direct, limit)))
    else:
        sources = [primary] * 3
    if decode is not None:
        # A response without Content-Length can end in the middle of JSON.
        sources = [(name, lambda read=read: decode(read())) for name, read in sources]
    return try_sources(task, sources, progress)


def fetch_envelope(url, public_key, progress=None):
    task = '获取公共配置清单' if url.endswith('config-latest.json') else '获取程序版本信息'
    envelope = read_public_file(url, 2*1024*1024, task, progress, decode=_response_json)
    # Never retry a failed signature check or accept different trust roots.
    try:
        if not isinstance(envelope, dict):
            raise ValueError
        return verify_envelope(envelope, public_key)
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise ValueError('更新清单格式或内容有误，已停止更新。请稍后重试或联系维护者。') from error


def verify_envelope(envelope, public_key):
    payload = base64.b64decode(envelope['payload'], validate=True)
    signature = base64.b64decode(envelope['signature'], validate=True)
    Ed25519PublicKey.from_public_bytes(base64.b64decode(public_key, validate=True)).verify(signature, payload)
    document = json.loads(payload)
    if document.get('product') != PRODUCT or document.get('schema') != 1:
        raise ValueError('更新清单产品或格式不匹配')
    return document


class _SizeExceeded(ValueError):
    """The changing Microsoft installer may have outgrown its pinned copy."""


def _stream_to(url, output, limit, progress=None, label=''):
    count = 0
    checksum = hashlib.sha256()
    with open_url(url) as stream:
        if hasattr(stream, 'headers') and 'text/html' in stream.headers.get('Content-Type', '').lower():
            raise UnexpectedResponse()
        while chunk := stream.read(1024*1024):
            count += len(chunk)
            if count > limit:
                raise _SizeExceeded('下载大小超过清单声明，已停止安装。')
            checksum.update(chunk)
            output.write(chunk)
            if progress:
                progress(f'{label} · {100*count//limit}%（{count/1024**2:.1f} / {limit/1024**2:.1f} MiB）')
    return count, checksum.hexdigest()


def _asset_api_url(tag, part, releases):
    """Resolve only an existing, signed asset name. API fields never supply a new host."""
    if tag not in releases:
        release = _api_json('/releases/tags/' + tag)
        if not isinstance(release, dict) or release.get('tag_name') != tag:
            raise UnexpectedResponse()
        number = release.get('id')
        if type(number) is not int or number <= 0:
            raise UnexpectedResponse()
        directory = f'/releases/{number}/attach_files'
        assets = _api_json(directory + '?per_page=100')
        if not isinstance(assets, list):
            raise UnexpectedResponse()
        releases[tag] = (directory, assets)
    directory, assets = releases[tag]
    for asset in assets:
        if (isinstance(asset, dict) and asset.get('browser_download_url') == part['url']
                and asset.get('name') == part['url'].rsplit('/', 1)[-1]
                and asset.get('size') == part['size']
                and type(asset.get('id')) is int and asset['id'] > 0):
            return API + directory + f"/{asset['id']}/download"
    raise UnexpectedResponse()


def _download_part(part, staging, label, progress, releases, preferred):
    url = checked_url(part['url'])
    relative = url.removeprefix(RELEASES)
    routes = {'主线路': lambda: url}
    if url.startswith(RELEASES) and ASSET_PATH.fullmatch(relative):
        tag = relative.split('/')[0]
        routes['备用线路'] = lambda: _asset_api_url(tag, part, releases)
        if GITHUB_MIRROR:
            routes['GitHub 镜像'] = lambda: MIRROR_RELEASES + relative

    def read(name):
        address = routes[name]()
        # Reopen/truncate on every attempt, even when the last stream failed mid-read.
        with staging.open('wb') as output:
            count, checksum = _stream_to(address, output, part['size'], progress, f'{label} · {name}')
        if count < part['size']:
            raise IncompleteDownload()
        if checksum != part['sha256']:
            raise ValueError(f'{label}校验失败，已丢弃该分块。请重试，若仍失败请联系维护者。')
        return name

    # If a route just delivered a verified part, try it first for the next one.
    order = sorted(routes, key=lambda name: name != preferred)
    if progress:
        progress(f'正在{label} · {order[0]}')
    sources = [(name, lambda name=name: read(name)) for name in (order*3)[:3]]
    return try_sources(label, sources, progress)


def cached_part(cache, part):
    """复用上一次发行留下的同哈希分块，避免整包重下。"""
    if not cache:
        return None
    path = Path(cache) / part['sha256']
    try:
        if path.is_file() and path.stat().st_size == part['size'] and digest(path) == part['sha256']:
            return path
    except OSError:
        return None
    return None


def download_package(description, destination, progress=lambda message: None, cache_dir=None):
    destination = Path(destination)
    temporary = destination.with_suffix('.partial')
    destination.parent.mkdir(parents=True, exist_ok=True)
    expected = description['size']
    checked_hash(description['sha256'])
    if type(expected) is not int or not 0 < expected <= 2*1024**3:
        raise ValueError('更新包大小无效')
    parts = description.get('parts') or []
    if not isinstance(parts, list) or not 1 <= len(parts) <= 32:
        raise ValueError('更新分块数量无效')
    cache = Path(cache_dir) if cache_dir else None
    if cache is not None:
        cache.mkdir(parents=True, exist_ok=True)
    staging = temporary.with_suffix('.chunk')
    try:
        direct = description.get('download_url')
        if isinstance(direct, str) and direct:
            checked_url(direct)
            def download_direct():
                with temporary.open('wb') as output:
                    return _stream_to(direct, output, expected, progress, '正在从官方源下载')
            try:
                count, checksum = try_sources('从官方源下载', [('官方源', download_direct)] * 2, progress)
            except (TransferError, _SizeExceeded):
                progress('官方源暂时不可用，改从备用线路下载…')
            else:
                if count == expected and checksum == description['sha256']:
                    os.replace(temporary, destination)
                    return destination
                # Microsoft's evergreen URL can change between two releases.
                progress('官方文件已变化，改用与清单匹配的备用文件…')
        releases = {}
        preferred = '主线路'
        total = 0
        reused = 0
        with temporary.open('wb') as output:
            for index, part in enumerate(parts):
                checked_hash(part['sha256'])
                if type(part['size']) is not int or not 0 < part['size'] <= 100_000_000:
                    raise ValueError('更新分块大小无效')
                cached = cached_part(cache, part)
                if cached is not None:
                    total += part['size']; reused += part['size']
                    if total > expected:
                        raise ValueError('下载大小超过清单声明')
                    with cached.open('rb') as source:
                        shutil.copyfileobj(source, output)
                    progress(f'复用本地分块 {index+1}/{len(parts)}，已节省 {reused//1024**2} MB')
                    continue
                preferred = _download_part(part, staging, f'下载分块 {index+1}/{len(parts)}',
                                           progress, releases, preferred)
                total += part['size']
                if total > expected:
                    raise ValueError('下载大小超过清单声明')
                with staging.open('rb') as source:
                    shutil.copyfileobj(source, output)
                if cache is not None:
                    os.replace(staging, cache / part['sha256'])
                else:
                    staging.unlink(missing_ok=True)
        if total != expected or digest(temporary) != description['sha256']:
            raise ValueError('更新包校验失败，已停止安装。请重试，若仍失败请联系维护者。')
        os.replace(temporary, destination)
        return destination
    finally:
        temporary.unlink(missing_ok=True)
        staging.unlink(missing_ok=True)


def safe_extract(archive, directory, config_only=False):
    directory = Path(directory).resolve()
    directory.mkdir(parents=True, exist_ok=False)
    with zipfile.ZipFile(archive) as source:
        names = set(); expanded = 0
        for item in source.infolist():
            relative = PurePosixPath(item.filename)
            parts = tuple(item.filename.rstrip('/').split('/'))
            if not parts or '\\' in item.orig_filename or relative.is_absolute() or any(
                p in {'.','..'} or re.search(r'[<>:"|?*\x00-\x1f]', p) or p.endswith(('.', ' '))
                or re.fullmatch(r'(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?', p, re.I) for p in parts):
                raise ValueError('更新包路径无效')
            name = str(relative).casefold()
            if name in names or stat.S_ISLNK(item.external_attr >> 16):
                raise ValueError('更新包含重复路径或符号链接')
            names.add(name); expanded += item.file_size
            if len(names)>15000 or expanded > 3*1024**3:
                raise ValueError('更新包解压大小超出限制')
            target = directory.joinpath(*parts)
            if not target.resolve().is_relative_to(directory):
                raise ValueError('更新包路径越界')
            if item.is_dir():
                target.mkdir(parents=True, exist_ok=True); continue
            if config_only and (target.suffix.lower() not in {'.json','.png','.webp','.jpg','.jpeg','.gif','.svg','.txt'}
                                or not (item.filename=='config.json' or item.filename.startswith('data/'))):
                raise ValueError('公共配置包含非数据文件')
            target.parent.mkdir(parents=True, exist_ok=True)
            with source.open(item) as data, target.open('wb') as output:
                import shutil
                shutil.copyfileobj(data, output)


def load_config(directory):
    return parse_config((Path(directory)/'config.json').read_bytes())


def parse_config(raw):
    document = json.loads(raw.decode('utf-8'))
    bindings = document.get('bindings')
    if document.get('schema') != 1 or not isinstance(bindings, dict) or set(bindings)!=BINDINGS:
        raise ValueError('公共配置格式无效')
    if not isinstance(bindings.get('characterKnowledge'),dict) or not bindings['characterKnowledge']:
        raise ValueError('公共角色配置缺失')
    if any(not isinstance(v,(dict,list)) for v in bindings.values()):
        raise ValueError('公共配置数据类型无效')
    return document
