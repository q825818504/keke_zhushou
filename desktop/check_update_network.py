"""Offline installer and updater tests. Only temporary data and disposable test keys."""
import base64
import errno
import hashlib
from http.client import IncompleteRead
import io
import json
import os
from pathlib import Path
import socket
import ssl
import tempfile
import unittest
from unittest.mock import MagicMock, call, patch
from urllib.error import HTTPError, URLError
from urllib.request import Request

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

import cloud_notes
import installer_entry as installer
import update_client as client
import update_protocol as protocol
from update_network import TransferError, friendly_error


def encoded(document):
    return json.dumps(document, ensure_ascii=False).encode()


def api_file(path, body):
    return io.BytesIO(encoded({'encoding':'base64', 'size':len(body), 'path':path,
                               'content':base64.b64encode(body).decode()}))


def checksum(data):
    return hashlib.sha256(data).hexdigest()


def package(*pieces):
    whole = b''.join(pieces)
    parts = []
    for i, data in enumerate(pieces, 1):
        name = f'program-0123456789ab-{i:03}.part'
        parts.append({'name': name, 'url': protocol.RELEASES + 'v1.20/' + name,
                      'size': len(data), 'sha256':checksum(data)})
    return {'size':len(whole), 'sha256':checksum(whole), 'parts':parts}


def reset():
    return URLError(ConnectionResetError(10054, 'reset'))


class BrokenStream(io.BytesIO):
    def read(self, size=-1):
        if self.tell():
            raise IncompleteRead(b'bad')
        return super().read(2)


class NetworkTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.key = Ed25519PrivateKey.generate()
        self.pub = base64.b64encode(self.key.public_key().public_bytes_raw()).decode()
        self.messages = []
        self.send = self.messages.append
        self.open = self.enterContext(patch.object(protocol, 'open_url'))
        self.sleep = self.enterContext(patch('update_network.time.sleep'))
        self.enterContext(patch.object(protocol, 'GITHUB_MIRROR', False))
        self.app = {'product':protocol.PRODUCT, 'schema':1, 'kind':'app', 'platform':'windows-x64',
                    'version':'1.20', 'revision':2, 'package':package(b'abc', b'defg')}

    def sign(self, doc):
        data = encoded(doc)
        return encoded({'payload':base64.b64encode(data).decode(),
                        'signature':base64.b64encode(self.key.sign(data)).decode()})

    def test_primary_success_needs_no_mirror_or_delay(self):
        self.open.return_value = io.BytesIO(self.sign(self.app))
        self.assertEqual(installer.install_manifest(self.pub, self.send), self.app)
        self.open.assert_called_once_with(protocol.CHANNEL + 'app-latest.json')
        self.sleep.assert_not_called()

    def test_wizard_10054_recovers_on_public_api(self):
        path = 'channels/v2/app-latest.json'
        self.open.side_effect = [reset(), api_file(path, self.sign(self.app))]
        self.assertEqual(installer.install_manifest(self.pub, self.send), self.app)
        self.assertEqual(self.open.call_args_list[-1], call(protocol.API + '/contents/' + path + '?ref=main'))
        self.sleep.assert_called_once_with(1)
        for expected in ('10054','2/3','自动重试','备用'):
            self.assertIn(expected, self.messages[0])

    def test_startup_recovers_when_two_routes_fail(self):
        self.open.side_effect = [TimeoutError(), HTTPError('url', 503, 'busy', {}, None),
                                 io.BytesIO(self.sign(self.app))]
        result = client.startup_check('1.19', self.root, self.pub, self.root, self.send)
        self.assertEqual(result['update'], self.app)
        self.assertEqual(self.sleep.call_args_list, [call(1),call(2)])
        self.assertIn('raw.giteeusercontent.com',self.open.call_args.args[0])
        self.assertEqual(json.loads((self.root/'highest-version.json').read_bytes())['revision'], 2)

    def test_all_routes_down_does_not_advance_version(self):
        self.open.side_effect = reset()
        with self.assertRaises(TransferError) as caught:
            client.startup_check('1.19',self.root,self.pub,self.root,self.send)
        msg = friendly_error(caught.exception)
        for expected in ('10054','3 次','程序版本','热点'):
            self.assertIn(expected,msg)
        self.assertNotIn('urlopen',msg)
        self.assertEqual(self.open.call_count,3)
        self.assertFalse((self.root/'highest-version.json').exists())

    def test_tampered_backup_signature_is_fatal(self):
        signed = json.loads(self.sign(self.app))
        signed['payload'] = base64.b64encode(encoded({**self.app,'revision':9})).decode()
        self.open.side_effect = [reset(),api_file('channels/v2/app-latest.json',encoded(signed))]
        with self.assertRaises(InvalidSignature) as caught:
            installer.install_manifest(self.pub,self.send)
        self.assertEqual(self.open.call_count,2)
        self.assertIn('签名',friendly_error(caught.exception))

    def test_html_and_wrong_api_path_are_never_used_as_manifest(self):
        self.open.side_effect = [io.BytesIO(b'<!doctype html>login'),
                                 api_file('channels/app-latest.json',self.sign(self.app)),
                                 io.BytesIO(self.sign(self.app))]
        self.assertEqual(installer.install_manifest(self.pub,self.send), self.app)
        self.assertEqual(self.open.call_count,3)

    def test_partial_manifest_with_or_without_content_length_switches_sources(self):
        path = 'channels/v2/app-latest.json'
        signed = self.sign(self.app)
        for headers in ({}, {'Content-Length': str(len(signed))}):
            with self.subTest(headers=headers):
                partial = io.BytesIO(signed[:25])
                partial.headers = headers
                self.open.side_effect = [partial, api_file(path, signed)]
                self.assertEqual(installer.install_manifest(self.pub, self.send), self.app)
                self.assertEqual(self.open.call_args.args[0], protocol.API + '/contents/' + path + '?ref=main')

    def test_no_retry_on_oversized_manifest(self):
        self.open.return_value = io.BytesIO(b'x'*(2*1024**2+1))
        with self.assertRaisesRegex(ValueError,'大小限制'):
            installer.install_manifest(self.pub)
        self.assertEqual(self.open.call_count,1)

    def test_untrusted_url_and_bad_certificate_stop_without_fallback(self):
        for url in ('http://gitee.com/asset', 'https://@gitee.com/x', 'https://gitee.com:82/x',
                    'https://github.com/someone/repo', 'https://evil.example/download'):
            with self.subTest(url=url),self.assertRaises(ValueError):
                protocol.fetch_envelope(url,self.pub)
        self.open.assert_not_called()
        self.open.side_effect = URLError(ssl.SSLCertVerificationError('invalid'))
        with self.assertRaises(URLError) as caught:
            installer.install_manifest(self.pub)
        self.assertIn('证书',friendly_error(caught.exception))
        self.assertEqual(self.open.call_count,1)

    def test_optional_github_mirror_is_scoped_and_verifies_bytes(self):
        with self.assertRaises(ValueError):
            protocol.checked_url(protocol.MIRROR_RAW + 'channels/v2/app-latest.json')
        with patch.object(protocol, 'GITHUB_MIRROR', True):
            self.open.side_effect = [reset(),reset(),io.BytesIO(self.sign(self.app))]
            self.assertEqual(installer.install_manifest(self.pub),self.app)
            self.assertEqual(self.open.call_args.args[0],protocol.MIRROR_RAW+'channels/v2/app-latest.json')
            self.open.side_effect = [reset(),reset(),io.BytesIO(b'abc')]
            protocol.download_package(package(b'abc'),self.root/'a.zip')
            url = self.open.call_args.args[0]
            self.assertTrue(url.startswith(protocol.MIRROR_RELEASES))
            redirect = protocol.RestrictedRedirect().redirect_request
            cdn = 'https://release-assets.githubusercontent.com/files/file.part'
            self.assertEqual(redirect(Request(url),None,302,'',{},cdn).full_url,cdn)
            for dest in ('https://github.com/other/repo',
                         'https://release-assets.githubusercontent.com.evil.example/file'):
                with self.assertRaises(ValueError):
                    redirect(Request(url),None,302,'',{},dest)
            with self.assertRaises(ValueError):
                redirect(Request(protocol.CHANNEL),None,302,'',{},cdn)

    def test_config_falls_back_to_api_then_keeps_local_on_outage(self):
        cached=self.root/'public-config'/'cached'
        doc={'schema':1,'bindings':{name:{'test':True} for name in protocol.BINDINGS},'assets':{}}
        protocol.atomic_json(cached/'config.json',doc)
        protocol.atomic_json(cached.parent/'current.json',{'directory':'cached','revision':3})
        cfg={'schema':1,'product':protocol.PRODUCT,'kind':'config','config_schema':1,
             'revision':4,'package':package(b'abc')}
        self.open.side_effect=[reset(),api_file('channels/v2/config-latest.json', self.sign(cfg)),
                               TimeoutError(),TimeoutError(),TimeoutError()]
        directory,warning=client.refresh_config(self.root,self.pub,self.root,self.send)
        self.assertEqual(directory,cached)
        self.assertIn('本地资料',warning)
        self.assertIn('超时',warning)
        self.assertIn('下载分块',warning)
        self.assertEqual(json.loads((cached.parent/'current.json').read_text())['revision'],3)

    def test_failed_asset_transfer_cleans_stage_and_preserves_data_chunk(self):
        bundled=self.root/'bundled'
        doc={'schema':1,'bindings':{name:{'test':True} for name in protocol.BINDINGS},'assets':{}}
        protocol.atomic_json(bundled/'config.json',doc)
        cfg={'kind':'config','config_schema':1,'revision':5,'package':package(b'full'),
             'data_package':package(b'data'),'assets_package':package(b'image')}
        def unpack(archive,folder,**kwargs):
            protocol.atomic_json(folder/'config.json',doc)
        self.open.side_effect=[io.BytesIO(b'data'),reset(),reset(),reset()]
        with patch('update_client.safe_extract',side_effect=unpack):
            directory,warning=client.refresh_config(self.root,self.pub,bundled,self.send,lambda *_:cfg)
        self.assertEqual(directory,bundled)
        self.assertIn('10054',warning)
        self.assertEqual(list((self.root/'public-config').iterdir()),[])
        self.assertEqual(list((self.root/'public-config-assets').iterdir()),[])
        self.assertEqual((self.root/'part-cache'/checksum(b'data')).read_bytes(),b'data')

    def test_notes_api_and_local_fallback(self):
        body='更新说明'.encode()
        self.open.side_effect=[TimeoutError(),api_file('notes/v1.20.md',body)]
        self.assertEqual(cloud_notes.read(cloud_notes.BASE+'v1.20.md'),body.decode())
        self.open.side_effect=reset()
        self.assertFalse(cloud_notes.refresh(self.root,'1.20'))
        self.assertEqual(self.open.call_count,4)

    def test_backup_resolves_exact_assets_and_truncates_interrupted_chunk(self):
        data=package(b'abc',b'defg')
        urls=[item['url'] for item in data['parts']]
        assets=[{'id':i,'name':p['name'],'size':p['size'],'browser_download_url':p['url']}
                for i,p in enumerate(data['parts'],1)]
        self.open.side_effect=[BrokenStream(b'xx'), io.BytesIO(encoded({'tag_name':'v1.20','id':42})),
                               io.BytesIO(encoded(assets)), io.BytesIO(b'abc'),io.BytesIO(b'd'),io.BytesIO(b'defg')]
        target=self.root/'application.zip'
        protocol.download_package(data,target,self.send)
        self.assertEqual(target.read_bytes(),b'abcdefg')
        self.assertEqual(self.open.call_args_list,[
            call(urls[0]),call(protocol.API+'/releases/tags/v1.20'),
            call(protocol.API+'/releases/42/attach_files?per_page=100'),
            call(protocol.API+'/releases/42/attach_files/1/download'),
            call(protocol.API+'/releases/42/attach_files/2/download'),call(urls[1])])
        self.assertTrue(any('不完整' in message for message in self.messages))
        self.assertTrue(any('备用线路 · 100%' in msg and '1/2' in msg for msg in self.messages))
        self.assertTrue(any('主线路 · 100%' in msg and '2/2' in msg for msg in self.messages))

    def test_backup_does_not_follow_metadata_url(self):
        fake={'id':30,'name':'program-0123456789ab-001.part','size':3,'browser_download_url':'https://evil.example'}
        self.open.side_effect=[reset(),io.BytesIO(encoded({'tag_name':'v1.20','id':42})),io.BytesIO(encoded([fake])),
                               io.BytesIO(b'abc')]
        target=self.root/'application.zip'
        protocol.download_package(package(b'abc'),target,self.send)
        self.assertEqual(target.read_bytes(),b'abc')
        self.assertEqual(self.open.call_count,4)
        self.assertEqual(self.open.call_args_list[0],self.open.call_args_list[-1])

    def test_verify_chunk_and_whole_package_before_replacing(self):
        target=self.root/'application.zip'
        target.write_bytes(b'old')
        for bad_chunk in (True,False):
            desc=package(b'abc')
            if not bad_chunk:
                desc['sha256']=checksum(b'zzz')
            self.open.side_effect=[io.BytesIO(b'zzz' if bad_chunk else b'abc')]
            with self.assertRaisesRegex(ValueError,'校验失败'):
                protocol.download_package(desc,target,self.send)
            self.assertEqual(target.read_bytes(),b'old')
            self.assertEqual(list(self.root.iterdir()),[target])
        self.sleep.assert_not_called()

    def test_first_install_can_resume_only_its_own_cache(self):
        root = self.root/'可可助手'
        self.open.side_effect=[io.BytesIO(self.sign(self.app)),io.BytesIO(b'abc'),reset(),reset(),reset()]
        with patch('install_space.require',return_value={'expanded':100}),patch('prerequisites.ensure'), \
                self.assertRaises(TransferError):
            installer.install(root,self.pub,self.send)
        self.assertEqual(installer.validate_destination(root),root)
        self.assertFalse(installer.recognized_install(root))
        self.assertFalse((root/'active-version.json').exists())
        self.assertEqual(list(root.iterdir()),[root/'part-cache'])
        self.open.side_effect=[io.BytesIO(b'defg')]
        protocol.download_package(self.app['package'],self.root/'test.bin',self.send,root/'part-cache')
        self.assertEqual((self.root/'test.bin').read_bytes(),b'abcdefg')
        self.assertTrue(any('复用本地分块 1/2' in text for text in self.messages))
        for path in [root/'part-cache'/'unknown.dat',root/'personal.txt']:
            path.write_bytes(b'keep')
            with self.assertRaisesRegex(ValueError,'其他文件'):
                installer.validate_destination(root)
            self.assertEqual(path.read_bytes(),b'keep')
            path.unlink()

    def test_first_install_finishes_after_disconnection_without_redownloading_good_chunk(self):
        root=self.root/'new'
        def unpack(archive,staging):
            self.assertEqual(archive.read_bytes(),b'abcdefg')
            protocol.atomic_json(staging/'_internal/release-info.json',
                                 {'version':'1.20','revision':2,'public_key':self.pub})
            (staging/'KekeAssistantApp.exe').write_bytes(b'never executed')
        fake_launcher=self.root/'dummy'
        fake_launcher.write_bytes(b'fixture launcher')
        self.open.side_effect=[io.BytesIO(self.sign(self.app)),io.BytesIO(b'abc'),reset(),reset(),reset(),
                               io.BytesIO(self.sign(self.app)),io.BytesIO(b'defg')]
        with patch('install_space.require',return_value={'expanded':100}),patch('prerequisites.ensure'), \
                patch('installer_entry.safe_extract',side_effect=unpack), patch('installer_entry.validated_config'), \
                patch('installer_entry.sys.executable',str(fake_launcher)),patch('installer_entry.shortcut'), \
                patch.dict('sys.modules',{'winreg':MagicMock()}):
            with self.assertRaises(TransferError):
                installer.install(root,self.pub,self.send)
            installer.install(installer.validate_destination(root),self.pub,self.send)
        self.assertEqual(json.loads((root/'active-version.json').read_bytes())['revision'],2)
        self.assertTrue(installer.recognized_install(root))
        self.assertFalse((root/installer.PENDING).exists())
        self.assertEqual(self.open.call_args_list.count(call(self.app['package']['parts'][0]['url'])),1)

    def test_official_runtime_change_and_network_outage_use_verified_fallback(self):
        data=b'runtime'
        desc={**package(data),'download_url':'https://aka.ms/vc14/vc_redist.x64.exe'}
        for replies in ([io.BytesIO(data+b' changed')], [TimeoutError(),TimeoutError()]):
            self.open.side_effect=[*replies,io.BytesIO(data)]
            target=self.root/'runtime.bin'
            protocol.download_package(desc,target,self.send)
            self.assertEqual(target.read_bytes(),data)
            self.assertEqual(self.open.call_args.args[0],desc['parts'][0]['url'])

    def test_reject_outdated_replica_before_install(self):
        newer={'version':'1.20','revision':3}
        self.open.side_effect=[io.BytesIO(self.sign(self.app)),io.BytesIO(self.sign(self.app))]
        with patch('install_space.require') as space:
            with self.assertRaisesRegex(ValueError,'同步'):
                installer.install(self.root,self.pub,self.send, minimum=newer)
            protocol.atomic_json(self.root/'active-version.json',newer)
            with self.assertRaisesRegex(ValueError,'早于'):
                installer.install(self.root,self.pub,self.send)
            space.assert_not_called()

    def test_no_retry_on_file_errors_or_proxy_login(self):
        for error,expected in [(OSError(errno.ENOSPC,'full'),'空间不足'),(PermissionError(),'写入'),
                               (HTTPError('url',407,'proxy',{},None),'代理')]:
            self.open.side_effect=error
            with self.subTest(expected=expected),self.assertRaises(OSError) as caught:
                protocol.download_package(package(b'hi'),self.root/'never.zip',self.send)
            self.assertIn(expected,friendly_error(caught.exception))
        self.assertEqual(self.open.call_count,3)
        self.sleep.assert_not_called()

    def test_missing_file_tries_another_route_but_does_not_repeat_404(self):
        self.open.side_effect=HTTPError('url',404,'missing',{},None)
        with self.assertRaises(TransferError) as caught:
            protocol.download_package(package(b'abc'),self.root/'test.zip',self.send)
        self.assertEqual(self.open.call_count,2)
        self.assertIn('404',friendly_error(caught.exception))
        self.assertFalse(list(self.root.iterdir()))

    def test_https_proxy_auth_does_not_trigger_more_requests(self):
        self.open.side_effect = URLError(OSError('Tunnel connection failed: 407 Proxy Authentication Required'))
        with self.assertRaises(URLError) as caught:
            installer.install_manifest(self.pub, self.send)
        self.assertIn('代理要求登录', friendly_error(caught.exception))
        self.open.assert_called_once()
        self.sleep.assert_not_called()

    def test_update_helper_receives_minimum_version_and_revision(self):
        app=self.root/'app'/'1.19'
        bundle=app/'_internal'
        bundle.mkdir(parents=True)
        (bundle/'update-helper.exe').write_bytes(b'inert')
        def check_child(command,**kwargs):
            protocol.atomic_json(command[-1],{'update':self.app})
            return MagicMock(returncode=0)
        with patch.object(client.sys,'executable',str(app/'app.exe')), \
                patch.object(client.sys,'_MEIPASS',str(bundle),create=True), \
                patch('update_client.subprocess.run',side_effect=check_child), \
                patch('update_client.subprocess.Popen') as launch:
            client.gate({},app,self.root)
        command=launch.call_args.args[0]
        self.assertEqual(command[command.index('--min-version')+1],'1.20')
        self.assertEqual(command[command.index('--min-revision')+1],'2')

    def test_errors_hide_internal_exception_and_url(self):
        for error,expected in [(URLError(socket.gaierror('unreachable')),'DNS'),(TimeoutError(),'超时'),
                               (URLError('[WinError 10054] reset'),'10054'),
                               (HTTPError('url',429,'wait',{},None),'频繁'),
                               (URLError('https://example.invalid/?token=private'),'网络')]:
            text=friendly_error(error)
            self.assertIn(expected,text)
            self.assertNotIn('urlopen',text)
            self.assertNotIn('private',text)

    @unittest.skipUnless(os.name=='nt','Windows installer')
    def test_hidden_update_window_retries_after_offline(self):
        import tkinter as tk
        from tkinter import ttk
        self.open.side_effect=[reset(),reset(),reset(),io.BytesIO(self.sign(self.app))]
        loop=tk.Tk.mainloop
        errors=[]
        def run(window):
            window.withdraw()
            def check():
                try:
                    texts=[w.cget('text') for w in window.winfo_children() if isinstance(w,tk.Label)]
                    if not any('10054' in text for text in texts):
                        window.after(25,check)
                        return
                    button=next(b for frame in window.winfo_children() for b in frame.winfo_children()
                                if isinstance(b,ttk.Button) and b.cget('text')=='重试')
                    self.assertFalse(button.instate(['disabled']))
                    button.invoke()
                    self.assertTrue(button.instate(['disabled']))
                except Exception as error:
                    errors.append(error)
                    window.destroy()
            window.after(80,check)
            window.after(4000,window.destroy)
            loop(window)
        with patch.object(tk.Tk,'mainloop',run),patch('diagnostics.failure'):
            result=client.check_window(lambda send:client.startup_check('1.19',self.root,self.pub,self.root,send))
        if errors:
            raise errors[0]
        self.assertEqual(result,{'update':self.app})

    @unittest.skipUnless(os.name=='nt','Windows installer')
    def test_hidden_wizard_retry_after_all_manifest_routes_failed(self):
        import tkinter as tk
        from tkinter import ttk
        import installer_wizard
        manifest={**self.app,'package':{**self.app['package'],'expanded_size':3000}}
        self.open.side_effect=[reset(),reset(),reset(),io.BytesIO(self.sign(manifest))]
        loop=tk.Tk.mainloop
        errors=[]
        states=[]
        def run(window):
            window.withdraw()
            def widgets(item):
                for child in item.winfo_children():
                    yield child
                    yield from widgets(child)
            def check():
                try:
                    buttons={w.cget('text'):w for w in widgets(window) if isinstance(w,ttk.Button)}
                    labels=' '.join(str(w.cget('text')) for w in widgets(window) if isinstance(w,ttk.Label))
                    if '10054' in labels and not buttons['重新检查'].instate(['disabled']) and not states:
                        self.assertTrue(buttons['开始安装'].instate(['disabled']))
                        self.assertNotIn('urlopen',labels)
                        self.assertIn('热点',labels)
                        states.append('offline')
                        buttons['重新检查'].invoke()
                        self.assertTrue(buttons['重新检查'].instate(['disabled']))
                    if not buttons['开始安装'].instate(['disabled']):
                        states.append('ready')
                        window.destroy()
                        return
                    window.after(25,check)
                except Exception as error:
                    errors.append(error)
                    window.destroy()
            window.after(20,check)
            window.after(4000,window.destroy)
            loop(window)
        with patch.object(tk.Tk,'mainloop',run),patch('prerequisites.present',return_value=True), \
                patch('diagnostics.failure'),patch('installer_entry.install') as install:
            installer_wizard.wizard(self.root/'client',self.pub)
            install.assert_not_called()
        if errors:
            raise errors[0]
        self.assertEqual(states,['offline','ready'])


if __name__=='__main__':
    unittest.main(verbosity=2)
