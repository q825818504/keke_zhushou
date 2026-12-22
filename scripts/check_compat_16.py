"""Offline verification for the local 1.6 host, Core, hashes and limits.

The current build/native-components bundle is always checked. The additional
historical isolation test needs both the v11 test script and the v11 binary.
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
from native.runtime_check import RUNTIME_IMPORTS, TOOLSET  # noqa: E402


def sha(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def check_runtime_requirements(bundle: Path, deployment: list[str]) -> None:
    """Ensure the installer and deployment check still cover the packaged DLLs."""
    imports = {}
    linkers = []
    for name in deployment:
        if not name.endswith('.dll'):
            continue
        with pefile.PE(str(bundle / name), fast_load=True) as pe:
            header = pe.OPTIONAL_HEADER
            linkers.append((header.MajorLinkerVersion, header.MinorLinkerVersion))
            pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_IMPORT']])
            for module in pe.DIRECTORY_ENTRY_IMPORT:
                dll = module.dll.decode('ascii').lower()
                if dll.startswith(('msvcp', 'vcruntime', 'concrt')):
                    imports.setdefault(dll, set()).update(item.name for item in module.imports)
    assert max(linkers) == TOOLSET, linkers
    assert imports.keys() == RUNTIME_IMPORTS.keys(), imports.keys()
    for dll, required in RUNTIME_IMPORTS.items():
        assert set(required) <= imports[dll], dll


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
    check_runtime_requirements(bundle_host.parent, deployment)
    previous = identity.get("previous_deployments") or []
    assert previous, "platform profile identity must retain previous deployments"
    official = [entry for entry in previous
                if entry.get("d3d12.dll") == host_builder.OFFICIAL_HOST_SHA256]
    assert official, "previous_deployments must retain the official 0.4.8 deployment"
    for name in deployment:
        if name != "d3d12.dll":
            assert official[0].get(name) == identity["files"][name] == manifest["files"][name], name

    assert identity["files"]["d3d12.dll"] == manifest["files"]["d3d12.dll"] == sha(bundle_host)
    assert identity["files"]["nte-core.exe"] == manifest["files"]["nte-core.exe"] == sha(bundle_core)
    assert inventory_identity["core_sha256"] == sha(bundle_core)
    assert manifest["platform_profile"] == identity["platform_profile"]
    assert identity["platform_profile"]["adapted_files"] == ["d3d12.dll", "nte-core.exe"]
    assert identity["platform_profile"]["adapted"]["d3d12.dll"]["adapted_sha256"] == sha(bundle_host)
    assert identity["platform_profile"]["adapted"]["nte-core.exe"]["adapted_sha256"] == sha(bundle_core)
    for name, expected in identity["files"].items():
        path = ROOT / "build/native-components" / name
        assert path.is_file() and sha(path) == expected, name
        assert manifest["file_sizes"][name] == path.stat().st_size, name

    host_bytes = bundle_host.read_bytes()
    assert b"compat_probe" not in host_bytes
    assert b"ok=%llu rva=" not in host_bytes
    host_pe = pefile.PE(data=host_bytes, fast_load=True)
    host_image = host_pe.get_memory_mapped_image()
    assert host_image[host_builder.GET_WORLD] == 0xE9
    jump_target = host_builder.GET_WORLD + 5 + struct.unpack_from(
        "<i", host_image, host_builder.GET_WORLD + 1
    )[0]
    assert jump_target == host_builder.FAST_GETWORLD
    # The 1.6 layout profile and both code caves must be populated.
    assert host_image[host_builder.LAYOUT + 0xA8] == 1
    assert struct.unpack_from("<Q", host_image, host_builder.LAYOUT + 0x88)[0] == 16
    assert any(host_image[host_builder.STUB : host_builder.STUB + 0xED])
    assert any(host_image[host_builder.VMP_BASE : host_builder.VMP_BASE + 0x1A0])
    # Host-side UID publication uses a read-only code section and a writable
    # data slot outside exception metadata.
    sections = {section.Name.rstrip(b"\0"): section for section in host_pe.sections}
    assert b".keke" in sections and len(host_pe.sections) == 10
    keke = sections[b".keke"]
    assert keke.VirtualAddress == host_builder.UID_CAPTURE
    assert keke.Characteristics & 0x20000000 and keke.Characteristics & 0x20
    assert not keke.Characteristics & 0x80000000
    state_section = next(
        section for section in host_pe.sections
        if section.VirtualAddress <= host_builder.UID_STATE
        < section.VirtualAddress + max(section.Misc_VirtualSize, section.SizeOfRawData)
    )
    assert state_section.Name.rstrip(b"\0") == b".detourd"
    assert state_section.Characteristics & 0x80000000
    assert not state_section.Characteristics & 0x20000000
    assert host_image[host_builder.UID_STATE : host_builder.UID_STATE + 8] == b"\0" * 8
    uid_code, _ = host_builder.asm_with_labels(host_builder.ASM_UID, host_builder.UID_CAPTURE)
    uid_binary = host_image[host_builder.UID_CAPTURE : host_builder.UID_CAPTURE + len(uid_code)]
    assert uid_binary[:7] == bytes.fromhex("4881ec08050000")
    assert any(uid_binary)
    for marker in host_builder.M.values():
        assert struct.pack("<I", marker) not in uid_binary

    assert parser.REFRESH_TIMEOUT > core_builder.CORE_TIMEOUT_S
    assert parser.PAGE_TIMEOUT >= 60 and parser.STATUS_TIMEOUT >= 15

    fixture = ROOT / "build/compat-research/test_host_v11.py"
    historical_host = fixture.parent / "compat-host-v11/d3d12.dll"
    host_test_note = "optional v11 isolation test skipped: historical script or DLL unavailable"
    if fixture.is_file() and historical_host.is_file():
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
