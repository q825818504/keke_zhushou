"""Export the prepared tutorial for local review, without installing a client."""
from pathlib import Path
import html
import json
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'build/desktop/public'
OUT = ROOT / 'artifacts/user-guide/optimized'


def read(name):
    return (PUBLIC / name).read_text(encoding='utf-8')


def export(destination):
    assets = destination / 'support'
    assets.mkdir(parents=True, exist_ok=True)
    excluded = {'desktop.js', 'public-config.js', 'user_guide.js'}
    for asset in PUBLIC.iterdir():
        if asset.suffix in {'.css', '.js', '.png'} and asset.name not in excluded:
            shutil.copyfile(asset, assets / asset.name)
    shutil.copytree(PUBLIC / 'data', assets / 'data')
    shutil.copyfile(PUBLIC / 'ABOUT.txt', destination / 'ABOUT.txt')
    bindings = json.loads(read('config.json'))['bindings']
    with (assets / 'public-config.js').open('w', encoding='utf-8') as fp:
        for name, data in bindings.items():
            literal = json.dumps(json.dumps(data, ensure_ascii=False), ensure_ascii=False)
            fp.write('window[' + json.dumps(name) + ']=JSON.parse(' + literal + ');\n')
    preview = read('guide-preview.html')
    shell = preview[preview.index('<div class="app-shell">'):preview.index('<main class="main-content">')]
    chrome = read('desktop.js')
    decorate = chrome[chrome.index('function decorateDesktopNavigation'):chrome.index("window.addEventListener('DOMContentLoaded'")]
    tutorial = read('user_guide.js')
    source = "frame.src = 'guide-preview.html';"
    if tutorial.count(source) != 1:
        raise ValueError("The tutorial iframe source changed. Update the offline preview builder.")
    tutorial = tutorial.replace(source, "frame.srcdoc = document.querySelector('#example').value;")
    tutorial = tutorial.replace('keke-guide-progress', 'keke-offline-preview-progress')
    (assets / 'tutorial.js').write_text(decorate + tutorial, encoding='utf-8')
    # The hash links below are only for reviewers of a file:// copy. The actual
    # application has no hash routing, direct-entry flag or local override.
    doc = """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; object-src 'none'">
<title>可可助手 · 新手教程预览</title><base href="./support/">
<link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="desktop.css"><link rel="stylesheet" href="user_guide.css">
<style>
.done {display:grid; place-content:center; justify-items:center; flex:1; padding:24px; text-align:center}
.done img{width:84px; height:84px; border-radius:18px}
.done h1 {font-size:26px;margin:24px 0 0}
.done p {color:var(--desktop-ink-secondary);margin:12px 0 24px;line-height:1.8}
.done button {border:0; border-radius:10px; background:var(--desktop-accent-strong); color:white; padding:12px 24px; font-size:15px; cursor:pointer}
.done a{color:var(--desktop-accent-strong);margin-top:16px}
</style></head><body class="desktop-mode user-mode">""" + shell + """
<main class="done">
<img src="mint-avatar.png" alt=""><h1>可可助手 · 离线教程</h1>
<p>此预览使用示例资料，不会更改客户端的阅读记录。<br>可以按功能回看，也可以选择「从头演示」。</p>
<button id="again" type="button">查看使用说明</button>
<a href="../manual.html">打开文字手册</a>
<a href="../preview.html">重新体验首次安装</a>
</main></div>
<textarea hidden id="example">""" + html.escape(preview) + """</textarea>
<script src="guide_lessons.js"></script><script src="tutorial.js"></script>
<script>
decorateDesktopNavigation(document);
document.querySelectorAll('#userPrimaryNav button,.desktop-utilities button').forEach(b=>b.disabled=true);
const review = /^#step-(\\d+)-(\\d+)$/.exec(location.hash);
if (!review) document.documentElement.dataset.guideRequired='true';
KekeUserGuide.create(async()=>{}, decorateDesktopNavigation);
const again=()=>document.querySelector('#userGuideButton').click();
document.querySelector('#again').onclick=again;
if (review) {
  again();
  const pages=KekeGuideLessons.flatMap(c=>c.pages);
  const page=pages[Number(review[1])-1], index=Number(review[2])-1;
  if (page?.topics[index]) {
    document.querySelector('.guide-index .guide-primary').click();
    const frame=document.querySelector('#userGuideDialog iframe');
    frame.addEventListener('load',()=>{
      const next=document.querySelector('.guide-card .guide-primary');
      for (let i=1;i<Number(review[1]);i++) next.click();
      document.querySelectorAll('.guide-point')[index].click();
    },{once:true});
  }
}
window.addEventListener('hashchange',()=>location.reload());
</script></body></html>"""
    (destination / 'preview.html').write_text(doc, encoding='utf-8')
    subprocess.run(['node', str(ROOT / 'scripts/guide_reference.cjs'), str(destination)], check=True)


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    archive = OUT.parent / 'Keke-Guide-Preview.zip'
    with TemporaryDirectory(dir=OUT.parent) as temp:
        folder = Path(temp) / 'guide'
        export(folder)
        with ZipFile(Path(temp) / archive.name, 'w', compression=ZIP_DEFLATED) as package:
            for file in sorted(folder.rglob('*')):
                if file.is_file():
                    package.write(file, file.relative_to(folder).as_posix())
        shutil.copytree(folder, OUT, dirs_exist_ok=True)
        (Path(temp) / archive.name).replace(archive)
    with ZipFile(archive) as package:
        bad = package.testzip()
        if bad:
            raise OSError(f'Invalid archive member {bad}')
        print(f'Offline preview verified: {len(package.namelist())} files')
    print(OUT / 'preview.html')
    print(archive)


if __name__ == '__main__':
    main()
