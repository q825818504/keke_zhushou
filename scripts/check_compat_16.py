"""Offline verification for the local 1.6 host, Core, hashes and limits.

This checks the pinned patched bundle that ships in
desktop/native-components-0.4.8.zip. It does not need the original upstream
binaries. When the local research fixture test_host_v11.py is present it is
run as well; a clean clone skips only that extra isolation test.
"""
from __future__ import annotations

import hashlib
import json
import struct
import subprocess
import sys
from pathlib import Path

import pefile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "desktop"))

import build_core_compat_16 as core_builder  # noqa: E402
import build_host_compat_16 as host_builder  # noqa: E402
from inventory import snapshot as parser  # noqa: E402


def sha(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> None:
    identity = load_json(ROOT / "desktop/native/component-identity.json")
    inventory_identity = load_json(ROOT / "desktop/inventory/component-identity.json")
    manifest = load_json(ROOT / "build/native-components/component-bundle.json")

    bundle_host = ROOT / "build/native-components/d3d12.dll"
    bundle_core = ROOT / "build/native-components/nte-core.exe"
    assert sha(bundle_host) == host_builder.PATCHED_HOST_SHA256
    assert sha(bundle_core) == core_builder.PATCHED_CORE_SHA256

    # The signed plugins, their signatures and the static database must match
    # the pinned official 0.4.8 host deployment and the current bundle.
    deployment = identity["deployment"]
    previous = identity.get("previous_deployments") or []
    assert previous, "local_compat identity must retain previous deployments"
    official = [entry for entry in previous
                if entry.get("d3d12.dll") == host_builder.OFFICIAL_HOST_SHA256]
    assert official, "previous_deployments must retain the official 0.4.8 deployment"
    for name in deployment:
        if name != "d3d12.dll":
            assert official[0].get(name) == identity["files"][name] == manifest["files"][name], name

    assert identity["files"]["d3d12.dll"] == manifest["files"]["d3d12.dll"] == sha(bundle_host)
    assert identity["files"]["nte-core.exe"] == manifest["files"]["nte-core.exe"] == sha(bundle_core)
    assert inventory_identity["core_sha256"] == sha(bundle_core)
    assert manifest["local_compat"] == identity["local_compat"]
    assert identity["local_compat"]["patched_files"] == ["d3d12.dll", "nte-core.exe"]
    assert identity["local_compat"]["patches"]["d3d12.dll"]["patched_sha256"] == sha(bundle_host)
    assert identity["local_compat"]["patches"]["nte-core.exe"]["patched_sha256"] == sha(bundle_core)
    for name, expected in identity["files"].items():
        path = ROOT / "build/native-components" / name
        assert path.is_file() and sha(path) == expected, name
        assert manifest["file_sizes"][name] == path.stat().st_size, name

    host_bytes = bundle_host.read_bytes()
    assert b"compat_probe" not in host_bytes
    assert b"ok=%llu rva=" not in host_bytes
    host_image = pefile.PE(data=host_bytes, fast_load=True).get_memory_mapped_image()
    assert host_image[host_builder.GET_WORLD] == 0xE9
    jump_target = host_builder.GET_WORLD + 5 + struct.unpack_from(
        "<i", host_image, host_builder.GET_WORLD + 1
    )[0]
    assert jump_target == host_builder.FAST_GETWORLD
    # The private ready layout and both code caves must be populated.
    assert host_image[host_builder.LAYOUT + 0xA8] == 1
    assert struct.unpack_from("<Q", host_image, host_builder.LAYOUT + 0x88)[0] == 16
    assert any(host_image[host_builder.STUB : host_builder.STUB + 0xED])
    assert any(host_image[host_builder.VMP_BASE : host_builder.VMP_BASE + 0x1A0])

    assert parser.REFRESH_TIMEOUT > core_builder.CORE_TIMEOUT_S
    assert parser.PAGE_TIMEOUT >= 60 and parser.STATUS_TIMEOUT >= 15

    fixture = ROOT / "build/compat-research/test_host_v11.py"
    host_test_note = "fixture unavailable"
    if fixture.is_file():
        host_test = subprocess.run(
            [sys.executable, str(fixture)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        )
        assert "v11 offline test OK" in host_test.stdout
        host_test_note = "host isolation test passed"

    version = subprocess.run(
        [str(bundle_core), "version", "--json"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    version_data = json.loads(version.stdout)
    assert version_data["core_version"] == "0.4.8" and version_data["protocol_version"] == 1
    print(
        "compat 1.6 offline check OK:",
        f"host={host_builder.PATCHED_HOST_SHA256[:12]}",
        f"core={core_builder.PATCHED_CORE_SHA256[:12]}",
        f"files={len(identity['files'])}",
        f"({host_test_note})",
    )


if __name__ == "__main__":
    main()
