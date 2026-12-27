"""Smoke test with the real Windows WebView2 renderer and a disposable profile."""
from pathlib import Path
from types import SimpleNamespace
import json
import os
import sys
import tempfile
import threading
import time
import traceback

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'desktop'))


def exercise(window, marker, completed):
    def wait_for(predicate):
        end = time.monotonic() + 20
        while time.monotonic() < end:
            if window.evaluate_js(predicate):
                return
            time.sleep(0.1)
        raise TimeoutError((predicate, window.evaluate_js('window.__desktopErrors')))

    try:
        wait_for("!!document.querySelector('#userGuideDialog[open] .guide-card:not([hidden])')")
        result = window.evaluate_js("""(()=>{
          const d=document.querySelector('#userGuideDialog');
          const next=d.querySelector('.guide-card .guide-primary');
          const count=d.querySelector('progress').max;
          const seen=new Set(), failed=[];
          for(let i=1;i<=count;i++) {
            const a=d.querySelector('.guide-spot').getBoundingClientRect();
            const b=d.querySelector('.guide-card').getBoundingClientRect();
            if(a.top<b.bottom && a.bottom>b.top && a.right>b.left && a.left<b.right) failed.push(i);
            if(!d.querySelector('.guide-example-error').hidden) failed.push(i);
            seen.add(d.querySelector('iframe').contentDocument.querySelector('[aria-current="page"]').dataset.userRoute);
            if(i<count) next.click();
          }
          return {count, label:next.textContent, seen:[...seen], errors:window.__desktopErrors,
                  failed, viewport:[innerWidth,innerHeight]};
        })()""")
        print(result, flush=True)
        assert result['label'] == '已阅读完毕' and len(result['seen']) == 11
        assert not result['errors'] and not result['failed']
        window.evaluate_js("document.querySelector('.guide-card .guide-primary').click()")
        wait_for("!document.querySelector('#userGuideDialog[open]')")
        assert json.loads(marker.read_text(encoding='utf-8'))['state'] == 'complete'
        # WebView2 suspends requestAnimationFrame in a hidden window. The
        # foreground browser suite checks automatic notes and their order.
        window.evaluate_js("""if (!document.querySelector('#releaseNotesDialog[open]')) {
          document.querySelector('#releaseNotesButton').click();
        }""")
        wait_for("!!document.querySelector('#releaseNotesDialog[open] button')")
        window.evaluate_js("document.querySelector('#releaseNotesDialog button').click()")
        wait_for("!document.querySelector('dialog[open]')")
        window.evaluate_js("document.querySelector('#userGuideButton').click()")
        wait_for("!!document.querySelector('#userGuideDialog[open] .guide-index:not([hidden])')")
        print('Hidden WebView2 smoke passed', flush=True)
        completed.set()
    except Exception:
        traceback.print_exc()
    finally:
        window.destroy()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(dir=root / 'build', ignore_cleanup_errors=True) as temp:
        os.environ['LOCALAPPDATA'] = temp
        import webview
        import runtime

        service = SimpleNamespace(status=lambda: {'job': {}, 'config': {}})
        server = runtime.public_server(Path(os.environ.get('KEKE_TEST_PUBLIC_ROOT', root / 'build/desktop/public')), 0, inventory=service, guide_required=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        success = threading.Event()
        try:
            window = webview.create_window('Guide QA', width=960, height=680, hidden=True, focus=False,
                                           url=f'http://127.0.0.1:{server.server_port}/index.html?desktop=user')
            webview.start(exercise, (window, runtime.APP_DATA / 'user-guide.json', success),
                          gui='edgechromium', private_mode=True, storage_path=str(Path(temp) / 'webview'))
        finally:
            server.shutdown()
            server.server_close()
        sys.exit(0 if success.is_set() else 1)
