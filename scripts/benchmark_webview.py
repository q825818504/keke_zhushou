"""Measure creation of a hidden WebView2 window against a compiled checkout."""
import json
import os
from pathlib import Path
import sys
import tempfile
from time import perf_counter
from types import SimpleNamespace

root = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]).resolve()
sys.path.insert(0, str(root / 'desktop'))
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    os.environ['LOCALAPPDATA'] = tmp
    import runtime
    import webview
    create = webview.create_window
    timings = {}

    def observe(*args, **kwargs):
        window = create(*args, **kwargs, hidden=True, focus=False)

        def loaded():
            timings['windowToLoad'] = (perf_counter() - start) * 1000

        window.events.loaded += loaded
        return window

    webview.create_window = observe
    service = SimpleNamespace(status=lambda: {}, close=lambda: None)
    public = root / 'build/desktop/public'
    server = runtime.public_server(public, 0, inventory=service)
    report = Path(tmp) / 'report.json'
    probe = """(() => {
        const navigation = performance.getEntriesByType('navigation')[0];
        return {checks:{team:userActiveRoute==='team' && !!document.querySelector('[data-user-team-generate]')},
                errors:window.__desktopErrors, engine:navigator.userAgent,
                navigation:navigation.loadEventEnd, dom:navigation.domContentLoadedEventEnd};
    })()"""
    start = perf_counter()
    runtime.launch_window('可可助手 · 启动测试', 'user', server, report=report, smoke_js=probe)
    data = json.loads(report.read_text(encoding='utf-8'))
    assert data['ok'] and 'windowToLoad' in timings, (data, timings)
    print(json.dumps({**timings, **data}, ensure_ascii=False))
