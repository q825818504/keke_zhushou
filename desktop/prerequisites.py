"""Redistributable runtime detection and signed-release prerequisite installation."""
from pathlib import Path
import os
import subprocess
from update_protocol import download_package
from native.runtime_check import runtime_libraries

DOWNLOADS={
    # Evergreen Bootstrapper（约 1.8 MB）：运行时自己联网装完整包，避免在 Gitee 附件里
    # 常驻 205 MB 的离线安装文件。支持 /silent /install，与离线包参数一致。
    'webview2':('MicrosoftEdgeWebView2Setup.exe','https://go.microsoft.com/fwlink/p/?LinkId=2124703'),
    'vcredist':('VC_redist.x64.exe','https://aka.ms/vc14/vc_redist.x64.exe')}


def present(name):
    if os.name!='nt': return False
    import winreg
    locations={
        'webview2':[(winreg.HKEY_LOCAL_MACHINE,r'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}','pv'),
                    (winreg.HKEY_CURRENT_USER,r'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}','pv')],
        'vcredist':[(winreg.HKEY_LOCAL_MACHINE,r'SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64','Installed')]}
    for hive,path,value in locations[name]:
        try:
            with winreg.OpenKey(hive,path,0,winreg.KEY_READ|winreg.KEY_WOW64_64KEY) as key:
                result=winreg.QueryValueEx(key,value)[0]
                if result and result!='0.0.0.0':
                    if name=='vcredist':
                        libraries = runtime_libraries()
                        if not libraries or any(row['state'] != 'ok' for row in libraries):
                            continue
                    return True
        except OSError: pass
    return False


def ensure(manifest,root,progress):
    for name in DOWNLOADS:
        if present(name): continue
        meta=manifest.get('prerequisites',{}).get(name)
        if not meta: raise RuntimeError('发行清单缺少必要运行组件：'+name)
        title='Microsoft Edge WebView2' if name=='webview2' else 'Microsoft Visual C++ x64'
        progress('正在准备 '+title+' 运行库…')
        installer=Path(root)/DOWNLOADS[name][0]
        download_package(meta,installer,lambda message:progress(f'{title} · {message}'))
        args=['/silent','/install'] if name=='webview2' else ['/install','/passive','/norestart']
        try:
            result=subprocess.run([str(installer),*args],timeout=600,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            if result.returncode not in (0,3010,1638) or not present(name):
                raise RuntimeError('运行组件安装未完成，请处理系统安装提示后重试：'+name)
        finally:
            # 失败重试不得把 220 MB 安装包留在安装根目录里。
            installer.unlink(missing_ok=True)
