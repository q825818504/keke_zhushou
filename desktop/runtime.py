"""Shared window runtime; deliberately has no editor or Git imports."""
from pathlib import Path
import ctypes
import atexit
import base64
import json
import os
import sys
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit, parse_qs
import mimetypes
import gzip
from functools import lru_cache
import hashlib
import secrets
import diagnostics

APP_DATA = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "KekeAssistant"
# Keep channel state separate while both clients retain the same user profile.
UPDATE_DATA = APP_DATA / "updates" / "v2"
BUNDLE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))


def single_instance(title, mode):
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.restype = ctypes.c_void_p
    handle = kernel.CreateMutexW(None, False, "Local\\KekeAssistantDesktop-" + mode)
    if ctypes.get_last_error() == 183:
        ctypes.windll.user32.FindWindowW.restype = ctypes.c_void_p
        existing = ctypes.windll.user32.FindWindowW(None, title)
        if existing:
            ctypes.windll.user32.ShowWindow(ctypes.c_void_p(existing), 9)
            ctypes.windll.user32.SetForegroundWindow(ctypes.c_void_p(existing))
        kernel.CloseHandle(ctypes.c_void_p(handle))
        return False
    atexit.register(lambda: kernel.CloseHandle(ctypes.c_void_p(handle)))
    return True


def message(title, text):
    ctypes.windll.user32.MessageBoxW(None, text, title, 0x40)


def local_workspace():
    """Locate the selected local data only; never expose its management files."""
    try:
        value = json.loads((APP_DATA / "admin-workspace.json").read_text(encoding="utf-8"))
        path = Path(value["path"]).resolve()
        if (path / "data/knowledge/characters.js").is_file():
            return path
        # Older projects use a different character bundle filename.
        if (path / "data/knowledge/character_overrides.js").is_file():
            return path
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return None


def public_server(root: Path, port: int, workspace=None, inventory=None, vision=None, configuration=None,
                  startup_warning=None, guide_required=False):
    inventory_token = secrets.token_urlsafe(32)
    # Consent belongs to this application run, never the persisted account config.
    native_risk = {'acknowledged': False, 'enabled': False}
    release_ready=False
    manifest = json.loads((root / "public-manifest.json").read_text(encoding="utf-8"))
    crash_lock=threading.Lock()
    allowed = set(manifest["files"]) | {"public-manifest.json"}
    packed = set(manifest.get("gzip", [])) & allowed
    knowledge_files = {name for name in allowed if name.startswith("data/knowledge/") and name.endswith(".js")}

    def data_root():
        return workspace() if callable(workspace) else workspace

    def source_for(relative):
        image = relative.startswith('data/' if configuration else 'data/resources/') and Path(relative).suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"}
        if relative not in allowed and not image:
            return None
        if relative not in knowledge_files and not image:
            return root / relative
        local = configuration or data_root()
        if local:
            source = (local / relative).resolve()
            boundary = local / ('data' if configuration else "data/resources" if image else "data/knowledge")
            if source.is_relative_to(boundary.resolve()) and source.is_file():
                return source
        return root / relative if relative in allowed else None

    def version():
        digest = hashlib.sha256()
        local = data_root()
        digest.update(str(local).encode())
        for relative in sorted(knowledge_files):
            source = source_for(relative)
            if source and source.is_file():
                digest.update(source.read_bytes())
        if local:
            for source in sorted((local / "data/resources/characters").glob("*/drive-layout.*")):
                if source.resolve().is_relative_to((local / "data/resources").resolve()):
                    digest.update(str(source.stat().st_mtime_ns).encode())
        return digest.hexdigest()

    # Cache by the selected configuration and file identity, including atomic
    # replacements. Do not copy player snapshots or API responses into this cache.
    config_lock = threading.Lock()

    @lru_cache(maxsize=1)
    def public_config_payload(directory, stamp):
        from update_protocol import parse_config
        raw = (Path(directory) / 'config.json').read_bytes()
        bindings = parse_config(raw)['bindings']
        # Hints are compiled locally, never accepted from a downloadable config.
        # The check and parsing both use the same bytes, even during replacement.
        if 'team_ratings' in manifest:
            bundled = hashlib.sha256(raw).hexdigest() == manifest['files'].get('config.json')
            bindings['kekeTeamRatings'] = manifest['team_ratings'] if bundled else None
        def assignment(key, value):
            # Treat all downloaded values as JSON data, including "__proto__".
            data = json.dumps(value, ensure_ascii=False, separators=(',', ':'))
            return f'window[{json.dumps(key)}]=JSON.parse({json.dumps(data, ensure_ascii=False)});'
        payload = '\n'.join(assignment(k,v) for k,v in bindings.items()).encode('utf-8', 'backslashreplace')
        return payload, gzip.compress(payload, compresslevel=3, mtime=0) if len(payload) >= 1024 else None

    def current_config():
        directory = configuration or root
        with config_lock:
            info = (Path(directory) / 'config.json').stat()
            return public_config_payload(directory, (info.st_ino, info.st_mtime_ns, info.st_size))

    def prepare_config():
        # Overlap parsing the public catalog with WebView2 startup. The actual
        # request rechecks the file and retains normal validation/error handling.
        try:
            current_config()
        except (OSError, ValueError, TypeError, AttributeError):
            pass

    @lru_cache(maxsize=32)
    def compressed_asset(payload):
        return gzip.compress(payload, compresslevel=3, mtime=0)

    def accepts_gzip(header):
        for entry in header.lower().split(','):
            name, _, options = entry.partition(';')
            if name.strip() == 'gzip':
                try:
                    return not options or float(options.split('=',1)[-1]) > 0
                except ValueError:
                    return False
        return False

    class ReadOnlyHandler(BaseHTTPRequestHandler):
        # Reuse loopback connections for the scripts, styles and portraits.
        # Close requests that could carry a body, including rejected writes.
        protocol_version = "HTTP/1.1"
        disable_nagle_algorithm = True
        timeout = 15

        def end_headers(self):
            fields = getattr(self, 'headers', {})
            if self.command != 'GET' or 'Content-Length' in fields or 'Transfer-Encoding' in fields:
                self.send_header("Connection", "close")
            super().end_headers()

        def handle_one_request(self):
            try: super().handle_one_request()
            except (ConnectionError, BrokenPipeError): pass
            except Exception:
                diagnostics.failure('本地功能请求失败')
                try: self.inventory_json({'error':'功能执行失败，请查看诊断日志'},500)
                except OSError: pass
        def log_message(self, *args):
            pass

        def inventory_json(self, value, code=200):
            payload = json.dumps(value, ensure_ascii=False).encode('utf-8')
            self.send_response(code)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_GET(self):
            if self.headers.get("Host") != "127.0.0.1:" + str(self.server.server_port):
                self.send_error(403)
                return
            relative = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
            if relative=='release/status':
                from release_lifecycle import release_status
                self.inventory_json(release_status(root,UPDATE_DATA));return
            if relative=='diagnostics/recent':
                self.inventory_json(diagnostics.recent()); return
            if ".." in Path(relative).parts or "\\" in relative:
                self.send_error(404)
                return
            if relative == 'inventory/status' and inventory:
                self.inventory_json({**inventory.status(), 'token':inventory_token, 'native_risk':dict(native_risk)})
                return
            if relative == 'inventory/ui-assembly/status' and inventory:
                self.inventory_json(inventory.ui_assembly.status())
                return
            if relative == 'inventory/snapshot' and inventory:
                params = parse_qs(urlsplit(self.path).query)
                account = params.get('account', [inventory.config['account']])[0]
                if not account or len(account)>80:
                    self.inventory_json({'error':'账号标签无效'}, 400)
                    return
                try:
                    result = inventory.view(account, params.get('source',['auto'])[0])
                    # The table only needs normalized records. Keep the full export
                    # endpoint compatible, including the original per-page evidence.
                    if params.get('view') == ['backpack']:
                        result = {key: result[key] for key in (
                            'account', 'account_uid', 'inventory', 'sources', 'selected_source', 'ocr_batch'
                        ) if key in result}
                    self.inventory_json(result)
                except (OSError, ValueError):
                    self.inventory_json({'error':'本机快照读取失败，请保留文件检查'}, 500)
                return
            if relative == 'inventory/management' and inventory:
                params=parse_qs(urlsplit(self.path).query)
                account=params.get('account',[inventory.config.get('account','默认账号')])[0]
                source=params.get('source',['auto'])[0]
                try:self.inventory_json(inventory.management.inspect(account,source))
                except ValueError as error:self.inventory_json({'error':str(error)},400)
                except OSError:self.inventory_json({'error':'背包管理标记读取失败，请保留文件检查'},500)
                return
            if relative.startswith('vision/') and vision:
                params=parse_qs(urlsplit(self.path).query)
                account=params.get('account',[inventory.config.get('account','默认账号') if inventory else '默认账号'])[0]
                try:
                    if relative=='vision/status':self.inventory_json({**vision.status(compact=True),'token':inventory_token})
                    elif relative=='vision/history':self.inventory_json(vision.history(account))
                    elif relative=='vision/batch':self.inventory_json(vision.load(account,params.get('id',[''])[0]))
                    elif relative=='vision/image':
                        source=vision.image(account,params.get('id',[''])[0],params.get('name',[''])[0])
                        payload=source.read_bytes();self.send_response(200)
                        self.send_header('Content-Type','image/png');self.send_header('Content-Length',str(len(payload)))
                        self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
                        self.end_headers();self.wfile.write(payload)
                    else:self.send_error(404)
                except (ValueError,OSError):self.inventory_json({'error':'视觉批次或图片读取失败'},400)
                return
            compressed = None
            if relative == 'public-config.js' and (root/'config.json').is_file():
                payload, compressed = current_config()
                mime = 'application/javascript; charset=utf-8'
            elif relative == "local-data-version":
                payload = json.dumps({"version": version()}).encode()
                mime = "application/json"
            else:
                source = root / (relative + '.gz') if relative in packed else source_for(relative)
                if source is None or not source.is_file():
                    self.send_error(404)
                    return
                payload = source.read_bytes()
                if relative in packed:
                    compressed = payload
                if relative == 'index.html' and guide_required:
                    payload = payload.replace(b'<html', b'<html data-guide-required="true"', 1)
                if relative=='index.html' and startup_warning:
                    import html
                    notice='<div class="inventory-status" data-tone="warning" role="status">'+html.escape(startup_warning)+'</div>'
                    payload=payload.decode('utf-8').replace('</header>','</header>'+notice,1).encode('utf-8')
                # Avoid the first Windows registry scan for the application's known formats.
                ext = Path(relative).suffix.lower()
                mime = "image/webp" if ext == ".webp" else (mimetypes.types_map.get(ext)
                    or mimetypes.guess_type(relative)[0] or "application/octet-stream")
            compressible = compressed is not None or len(payload) >= 1024 and relative.endswith(('.js', '.css'))
            encoded = compressible and accepts_gzip(self.headers.get('Accept-Encoding', ''))
            if encoded:
                payload = compressed or compressed_asset(payload)
            elif relative in packed:
                payload = gzip.decompress(payload)
            self.send_response(200)
            self.send_header("Content-Type", mime + ("; charset=utf-8" if mime.startswith("text/") else ""))
            self.send_header("Cache-Control", "no-store")
            if compressible:
                self.send_header("Vary", "Accept-Encoding")
            if encoded:
                self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_POST(self):
            nonlocal release_ready, guide_required
            expected_host = '127.0.0.1:' + str(self.server.server_port)
            if (self.headers.get('Host') != expected_host or self.headers.get('Origin') != 'http://' + expected_host
                or self.headers.get('X-Keke-Inventory') != inventory_token):
                self.send_error(403)
                return
            path=urlsplit(self.path).path
            if guide_required and not (path.startswith('/release/') or path == '/diagnostics/client-error'):
                self.inventory_json({'error': '请先完成新手引导并点击「已阅读完毕」。'}, 403)
                return
            if path.startswith('/diagnostics/'):
                try:
                    length=int(self.headers.get('Content-Length','0'))
                    if not 0<=length<=4096:raise ValueError('请求太大')
                    body=json.loads(self.rfile.read(length) or '{}')
                    if path=='/diagnostics/export':
                        if not isinstance(body,dict) or body.get('consent') is not True:
                            self.inventory_json({'error':'请先确认诊断包的采集范围。'},400)
                            return
                        if not crash_lock.acquire(blocking=False):
                            self.inventory_json({'error':'诊断包正在生成，请稍候。'},409)
                            return
                        try:
                            from launch_report import integrated_export
                            file,notice=integrated_export(getattr(inventory,'components',None),root,manifest,configuration)
                        finally:
                            crash_lock.release()
                        try:os.startfile(str(file.parent))
                        except OSError:pass
                        self.inventory_json({'file':str(file),'notice':notice})
                    elif path=='/diagnostics/refresh':
                        diagnostics.refresh_windows_events();self.inventory_json(diagnostics.recent())
                    elif path=='/diagnostics/client-error':
                        diagnostics.event('界面错误',detail=str(body.get('message',''))[:2000]);self.inventory_json({'ok':True})
                    else:self.send_error(404)
                except Exception:
                    diagnostics.failure('诊断操作失败');self.inventory_json({'error':'诊断操作失败，请查看本地日志'},500)
                return
            if path in ('/release/ready','/release/acknowledge','/release/guide-complete'):
                from release_lifecycle import cleanup_versions, acknowledge, complete_user_guide
                length=int(self.headers.get('Content-Length','0'))
                if not 0<=length<=4096:self.send_error(400);return
                self.rfile.read(length)
                if path == '/release/guide-complete':
                    if guide_required:
                        try:
                            complete_user_guide(APP_DATA)
                        except OSError:
                            diagnostics.failure('新手引导确认未保存')
                            self.inventory_json({'error': '无法保存阅读记录，请检查磁盘空间和写入权限后重试。'}, 500)
                            return
                        guide_required = False
                elif path.endswith('acknowledge'):acknowledge(root,UPDATE_DATA)
                elif not release_ready:
                    release_ready=True
                    threading.Thread(target=cleanup_versions,args=(sys.executable,getattr(sys,'frozen',False)),daemon=True,name='release-cleanup').start()
                self.inventory_json({'ok':True});return
            diagnostics.event('功能请求',path=path)
            path = urlsplit(self.path).path
            if vision and path in ('/vision/start','/vision/cancel','/vision/stop-capture','/vision/open-folder','/vision/correct'):
                try:
                    length=int(self.headers.get('Content-Length','0'))
                    if not 0<length<=96*1024*1024 or self.headers.get('Content-Type')!='application/json':raise ValueError('请求格式或大小无效')
                    body=json.loads(self.rfile.read(length))
                    if not isinstance(body,dict):raise ValueError('请求格式无效')
                    if path=='/vision/cancel':result=vision.cancel()
                    elif path=='/vision/stop-capture':result=vision.stop_capture()
                    elif path=='/vision/open-folder':result=vision.open_folder(body.get('account'),body.get('id'))
                    elif path=='/vision/correct':result=vision.correct(body.get('account'),body.get('id'),body.get('index'),body.get('record'))
                    else:
                        if inventory:
                            with inventory.lock:
                                if inventory.native_busy():raise ValueError('请先等待原生读取或装备操作结束')
                                mode=body.get('mode')
                                account=body.get('account')
                                profile=inventory.accounts.get(account)
                                supplied_uid=body.get('account_uid')
                                if mode=='retry':
                                    if not profile:raise ValueError('请先选择识别批次所属账号资料')
                                    batch=vision.load(account,body.get('id'))
                                    account_uid=batch.get('account_uid') or profile.get('uid')
                                    if supplied_uid and supplied_uid!=account_uid:raise ValueError('重试UID与原批次不一致')
                                    if not account_uid:raise ValueError('此旧批次尚未绑定UID，请先在背包数据中手动绑定账号资料')
                                    if profile.get('uid') != account_uid:raise ValueError('请先将此批次所属资料手动绑定到对应 UID')
                                else:
                                    from inventory.accounts import validate_uid
                                    account_uid=validate_uid(supplied_uid)
                                    profile=inventory.accounts.resolve_uid(account_uid)
                                    account=profile['account']
                                result=vision.start(mode,account,body.get('count'),body.get('files'),body.get('id'),account_uid)
                        else:result=vision.start(body.get('mode'),body.get('account'),body.get('count'),body.get('files'),body.get('id'),body.get('account_uid'))
                    self.inventory_json(result)
                except (ValueError,OSError) as error:
                    diagnostics.failure('识别扫描请求失败');self.inventory_json({'error':str(error)},400)
                return
            if not inventory or path not in ('/inventory/risk/acknowledge','/inventory/risk-mode','/inventory/start','/inventory/cancel','/inventory/delete','/inventory/account/delete','/inventory/account/select','/inventory/account/note','/inventory/account/bind','/inventory/components/check','/inventory/components/deploy','/inventory/components/remove',
                '/inventory/equipment/inspect','/inventory/equipment/preview','/inventory/equipment/assemble-preview','/inventory/equipment/start','/inventory/equipment/cancel',
                '/inventory/equipment/save-build','/inventory/equipment/delete-build','/inventory/equipment/saved-preview',
                '/inventory/equipment/state-preview','/inventory/equipment/state-start','/inventory/equipment/state-cancel',
                '/inventory/management/save','/inventory/ultra-priorities/save','/inventory/game-directory/detect','/inventory/game-directory/browse',
                '/inventory/ui-assembly/start','/inventory/ui-assembly/cancel'):
                self.send_error(404)
                return
            try:
                length = int(self.headers.get('Content-Length','0'))
                max_length=8*1024*1024 if path=='/inventory/management/save' else 256*1024 if path=='/inventory/equipment/state-preview' else 4096
                if not 0 <= length <= max_length or self.headers.get('Content-Type') != 'application/json':
                    raise ValueError('请求格式无效')
                body = json.loads(self.rfile.read(length))
                if not isinstance(body,dict):
                    raise ValueError('请求格式无效')
                if path in ('/inventory/game-directory/detect', '/inventory/game-directory/browse'):
                    from game_directory import find_game_directories
                    browse = path.endswith('/browse')
                    if browse:
                        picker = getattr(self.server, 'pick_game_folder', None)
                        if not picker:
                            raise ValueError('请在 Windows 桌面端浏览文件夹，或直接粘贴游戏路径。')
                        try:
                            chosen = picker()
                        except Exception as error:
                            raise ValueError('无法打开文件夹选择窗口，请直接粘贴游戏路径。') from error
                        if not chosen:
                            self.inventory_json({'cancelled':True})
                            return
                        directory = chosen if isinstance(chosen, str) else chosen[0]
                    else:
                        directory = body.get('directory', '')
                    result = {'directories':find_game_directories(directory, discover=not browse)}
                elif path in ('/inventory/risk/acknowledge', '/inventory/risk-mode'):
                    with inventory.lock:
                        if path.endswith('/acknowledge'):
                            native_risk['acknowledged'] = True
                        else:
                            enabled = body.get('enabled')
                            if type(enabled) is not bool:raise ValueError('风险模式状态无效')
                            if enabled and not native_risk['acknowledged']:raise ValueError('请先阅读并确认 DLL 读取风险提示')
                            if inventory.native_busy():raise ValueError('请等待当前原生读取或装备操作结束后再切换风险模式')
                            native_risk['enabled'] = enabled
                        result = dict(native_risk)
                elif path=='/inventory/account/delete':
                    result=inventory.delete_account(body.get('account'),body.get('uid'))
                elif path=='/inventory/account/select':
                    result=inventory.select_account(body.get('account'))
                elif path=='/inventory/account/note':
                    result=inventory.set_account_note(body.get('account'),body.get('note'))
                elif path=='/inventory/account/bind':
                    result=inventory.bind_account_uid(body.get('account'),body.get('uid'),body.get('replace_existing',False))
                elif path=='/inventory/ui-assembly/start':
                    result=inventory.ui_assembly.start(body.get('account'),body.get('source'),body.get('role_name'),
                        body.get('role_id'),body.get('board'),body.get('core'),body.get('modules'),body.get('role_alias'),body.get('source_saved_at'))
                elif path=='/inventory/ui-assembly/cancel':
                    result=inventory.ui_assembly.cancel()
                elif path=='/inventory/equipment/state-preview':
                    result=inventory.state_actions.preview(body.get('account'),body.get('source'),body.get('instance_ids'),body.get('field'))
                elif path=='/inventory/equipment/state-start':
                    if not (native_risk['acknowledged'] and native_risk['enabled']):
                        raise ValueError('请先在读取数据中启用风险模式，再修改游戏装备状态')
                    result=inventory.state_actions.start(body.get('token'))
                elif path=='/inventory/equipment/state-cancel':
                    result=inventory.state_actions.cancel()
                elif path=='/inventory/management/save':
                    result={'annotations':inventory.management.save(body.get('account'),body.get('source'),body.get('updates'))}
                elif path=='/inventory/ultra-priorities/save':
                    result=inventory.ultra.save(body.get('account'),body.get('account_uid'),body.get('character_id'),body.get('priorities'))
                elif '/equipment/' in path:
                    action=path.rsplit('/',1)[1]
                    if action=='inspect':
                        result=inventory.equipment.inspect(body.get('account') or inventory.config.get('account'))
                        if body.get('ultra') is True and result.get('ready'):
                            uid = result['account_uid']
                            try:
                                result['ultra'] = {'roles': inventory.ultra.load(uid), 'file': str(inventory.ultra.path_for(uid))}
                            except (ValueError, OSError) as error:
                                result['ultra'] = {'error': str(error)}
                    elif action=='save-build':result=inventory.equipment.save_build_plan(body.get('account'),body.get('selection_id'),body.get('character_id'),body.get('core'),body.get('modules'),body.get('exclude_others'),body.get('complete'))
                    elif action=='delete-build':result=inventory.equipment.delete_build_plan(body.get('account'),body.get('character_id'))
                    elif action=='saved-preview':result=inventory.equipment.preview_saved(body.get('account'),body.get('character_id'))
                    elif action=='preview':result=inventory.equipment.preview(body.get('account'),body.get('character_ids'),body.get('categories'))
                    elif action=='assemble-preview':result=inventory.equipment.preview_assembly(body.get('account'),body.get('selection_id'),body.get('character_id'),body.get('core'),body.get('modules'),body.get('placement_mode'))
                    elif action=='start':result=inventory.equipment.start(body.get('token'))
                    else:result=inventory.equipment.cancel()
                elif path=='/inventory/delete':
                    result=inventory.delete(body.get('account'),body.get('source'))
                elif '/components/' in path:
                    if not inventory.components:raise ValueError('此版本尚未内置原生组件')
                    action=path.rsplit('/',1)[1]
                    method={'check':inventory.components.inspect,'deploy':inventory.components.deploy,'remove':inventory.components.remove}[action]
                    if action=='check':
                        diagnostics.refresh_windows_events()
                    diagnostics.event('原生组件操作开始',action=action,requested_game_directory=body.get('game_directory'),
                        risk_mode_enabled=bool(native_risk['acknowledged'] and native_risk['enabled']))
                    with inventory.lock:
                        if action=='deploy' and not (native_risk['acknowledged'] and native_risk['enabled']):
                            raise ValueError('请先在读取数据中启用风险模式，再部署 DLL 组件')
                        if inventory.native_busy():raise ValueError('原生读取或装备操作期间不能修改组件')
                        result=method(body.get('game_directory'))
                    diagnostics.event('原生组件操作完成',action=action,bundle_ready=result.get('bundle_ready'),
                        deployment_ready=result.get('deployment_ready'),endpoint_scan_state=result.get('endpoint_scan_state'),
                        issue_count=len(result.get('issues',[])))
                else:
                    with inventory.lock:
                        if path=='/inventory/start' and not (native_risk['acknowledged'] and native_risk['enabled']):
                            raise ValueError('请先在读取数据中启用风险模式，再使用 DLL 读取')
                        result = inventory.cancel() if path.endswith('/cancel') else inventory.start(account=body.get('account'))
                self.inventory_json(result)
            except (ValueError, OSError, RuntimeError) as error:
                diagnostics.failure('原生读取、装备或组件操作失败')
                self.inventory_json({'error':str(error)}, 400)


    server = ThreadingHTTPServer(("127.0.0.1", port), ReadOnlyHandler)
    if (root/'config.json').is_file():
        server.prepare_config = prepare_config
    server.vision = vision
    server.inventory = inventory
    return server


def launch_window(title, mode, server, api=None, report=None, screenshot=None, smoke_js=None, smoke_action=None):
    if mode == 'user' and os.name == 'nt':
        try:
            if ctypes.windll.shell32.IsUserAnAdmin():
                title += '（管理员运行）'
        except OSError:
            pass
    profile = APP_DATA / ("desktop-" + mode)
    profile.mkdir(parents=True, exist_ok=True)
    if hasattr(server, 'prepare_config'):
        threading.Thread(target=server.prepare_config, daemon=True).start()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    import webview
    window = webview.create_window(title, "http://127.0.0.1:" + str(server.server_port) + "/index.html?desktop=" + mode,
                                  js_api=api, width=1380, height=900, min_size=(960, 680),
                                  background_color="#f7f7fa", text_select=True)
    if mode == 'user':
        server.pick_game_folder = lambda: window.create_file_dialog(webview.FileDialog.FOLDER, allow_multiple=False)
    if api is not None:
        api._window = window
    loaded = threading.Event()
    window.events.loaded += lambda: loaded.set()
    if api is not None:
        def allow_close():
            if report or not getattr(api, "_dirty", False):
                return True
            return ctypes.windll.user32.MessageBoxW(None, "编辑有未保存的修改，仍要关闭吗？", title, 0x24) == 6
        window.events.closing += allow_close
    webview.settings["ALLOW_DOWNLOADS"] = True
    def smoke():
        result = {"ok": False, "mode": mode}
        try:
            if not loaded.wait(35):
                raise RuntimeError("Desktop window did not load")
            time.sleep(1)
            if smoke_action:
                window.evaluate_js(smoke_action)
                deadline = time.monotonic() + 15
                while not window.evaluate_js("window.__saveTestDone === true"):
                    if time.monotonic() > deadline:
                        raise RuntimeError("Actual EXE save did not complete: " + str(window.evaluate_js("document.querySelector('#toastText').textContent")))
                    time.sleep(.15)
            result.update(window.evaluate_js(smoke_js))
            if api is not None:
                result.setdefault("checks", {})["noUnsavedAfterTest"] = not api._dirty
            result["ok"] = not result.get("errors") and all(result.get("checks", {}).values())
            if screenshot:
                from System import Func, Object
                time.sleep(.5)
                tasks = []
                def capture_content():
                    tasks.append(window.native.webview.CoreWebView2.CallDevToolsProtocolMethodAsync(
                        "Page.captureScreenshot", '{"format":"png","captureBeyondViewport":false}'))
                    return None
                window.native.webview.Invoke(Func[Object](capture_content))
                payload = json.loads(tasks[0].Result)["data"]
                Path(screenshot).write_bytes(base64.b64decode(payload))
        except Exception:
            result["error"] = traceback.format_exc()
        finally:
            Path(report).parent.mkdir(parents=True, exist_ok=True)
            Path(report).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
            window.destroy()

    try:
        webview.start(smoke if report else None, gui="edgechromium", private_mode=bool(report),
                      storage_path=str(profile),icon=str(BUNDLE/'assets/mint-avatar.ico') if (BUNDLE/'assets/mint-avatar.ico').is_file() else None)
    finally:
        if getattr(server,"vision",None):
            server.vision.close()
        if getattr(server, "inventory", None):
            server.inventory.close()
        server.shutdown()
        server.server_close()


def guarded(main):
    mode='startup' if '--startup-check' in sys.argv else ('admin' if 'admin' in Path(sys.argv[0]).name.lower() else 'user')
    diagnostics.initialize(mode)
    try:
        main()
    except Exception as error:
        diagnostics.failure('助手未处理异常')
        APP_DATA.mkdir(parents=True, exist_ok=True)
        (APP_DATA / "desktop-error.log").write_text(traceback.format_exc(), encoding="utf-8")
        detail = str(error)
        if isinstance(error, OSError) and getattr(error, "winerror", None) == 10048:
            detail = "本地服务端口已被占用。请关闭之前启动的管理服务或助手实例后重试。"
        message("可可助手启动失败", detail + "\n\n详细日志：" + str(APP_DATA / "desktop-error.log"))
