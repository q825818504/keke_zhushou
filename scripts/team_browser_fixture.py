"""Serve a disposable, freshly compiled user page. Never read player profiles."""
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import json
import os
import sys

root = Path(__file__).resolve().parents[1]
build = root / "build/desktop"
build.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(root / "desktop"))

with TemporaryDirectory(prefix="team-check-", dir=build) as temp:
    os.environ["LOCALAPPDATA"] = str(Path(temp) / "profile")
    import prepare_public
    from runtime import public_server

    prepare_public.OUTPUT = Path(temp) / "public"
    release = json.loads((root / "desktop/release-state.json").read_text(encoding="utf-8"))
    with redirect_stdout(sys.stderr):
        prepare_public.prepare_public(release["last_published"], release.get("app_revision", 0))
    # The desktop shell checks this local endpoint before showing release notes.
    # No player account or inventory access is needed for a team-only regression.
    class EmptyInventory:
        def status(self):
            return {}

    with public_server(prepare_public.OUTPUT, 0, inventory=EmptyInventory()) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        print(json.dumps({"port": server.server_port}), flush=True)
        try:
            sys.stdin.readline()
        finally:
            server.shutdown()
            worker.join(5)
