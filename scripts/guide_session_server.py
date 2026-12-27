"""One short-lived local desktop session with an empty disposable Windows profile."""
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from types import SimpleNamespace

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "desktop"))
public = Path(os.environ.get('KEKE_TEST_PUBLIC_ROOT', sys.argv[1])).resolve()
with TemporaryDirectory(prefix="learn-", dir=root / "build") as scratch:
    os.environ["LOCALAPPDATA"] = os.environ.get("KEKE_GUIDE_TEST_PROFILE", scratch)
    import runtime
    from release_lifecycle import needs_user_guide
    from update_protocol import atomic_json

    install = Path(scratch) / "guide"
    atomic_json(install / "active-version.json", {"first_install": True})
    executable = install / "app/preview/KekeAssistantApp.exe"
    required = needs_user_guide(executable, runtime.APP_DATA, runtime.UPDATE_DATA)
    inventory = SimpleNamespace(status=lambda: {"job": {}, "config": {}})
    server = runtime.public_server(public, 0, inventory=inventory, guide_required=required)
    loop = Thread(target=server.serve_forever, args=(0.02,), daemon=True)
    loop.start()
    try:
        print(server.server_port, flush=True)
        sys.stdin.readline()
    finally:
        server.shutdown()
        server.server_close()
        loop.join(1)
