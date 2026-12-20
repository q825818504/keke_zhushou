"""Build the local 1.6 compatibility Core (nte-core.exe) from pinned 0.4.8.

The official Core waiting loop in native.snapshot.refresh grants a snapshot
job only 65 seconds (mov ecx, 0x41 at RVA 0xdaa17).  On game 1.6 the Combat
plugin's complete equipment, character and all-items scans take roughly
3-5 minutes, so the official Core returns request_timeout before the plugin
can finish.

This script changes only that immediate to 900 seconds (0x384).  Protocol,
capabilities, embedded data handling and all other code stay untouched.
The companion compatibility host extends the plugin's matching 60-second
limits to the same 900 seconds in loaded module memory.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import struct
from pathlib import Path

import pefile

ROOT = Path(__file__).resolve().parents[1]
OFFICIAL_CORE_SHA256 = "03f778f2308db4e94efb08351d628af669edc121a287e535da94a8152203b787"
PATCHED_CORE_SHA256 = "f0c8520ab00213997816813a49e8144658b765ada60156c75f90b0cd7df7972a"
CORE_TIMEOUT_S = 900
TIMEOUT_IMMEDIATE_RVA = 0xDAA18
WINDOW_RVA = 0xDAA10
WINDOW_ORIGINAL = bytes.fromhex("84c0b805000000b941000000480f45c14839c772a4")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def patch_core(source: bytes) -> bytes:
    if sha256(source) != OFFICIAL_CORE_SHA256:
        raise ValueError("source Core is not the pinned official 0.4.8 nte-core.exe")
    pe = pefile.PE(data=source, fast_load=True)
    image = pe.get_memory_mapped_image()
    if image[WINDOW_RVA : WINDOW_RVA + len(WINDOW_ORIGINAL)] != WINDOW_ORIGINAL:
        raise ValueError("Core timeout wait-loop signature does not match pinned build")
    data = bytearray(source)
    offset = pe.get_offset_from_rva(TIMEOUT_IMMEDIATE_RVA)
    if data[offset - 1 : offset + 4] != b"\xb9\x41\x00\x00\x00":
        raise ValueError("Core timeout immediate does not match pinned build")
    data[offset : offset + 4] = struct.pack("<I", CORE_TIMEOUT_S)
    result = bytes(data)
    if PATCHED_CORE_SHA256 and sha256(result) != PATCHED_CORE_SHA256:
        raise ValueError("patched Core SHA-256 mismatch")
    return result


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json(path: Path, value: dict) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _update_local_compat(identity: dict, core_hash: str) -> None:
    compat = identity.setdefault("local_compat", {})
    patches = compat.setdefault("patches", {})
    compat.setdefault("game_version", "1.6")
    compat.setdefault("target", "0.4.8")
    patches["nte-core.exe"] = {
        "original_sha256": OFFICIAL_CORE_SHA256,
        "patched_sha256": core_hash,
        "scope": "Core native.snapshot.refresh wait limit 65s -> 900s",
        "reason": (
            "RVA 0xdaa18 immediate (mov ecx, 0x41 -> 0x384) lets the pinned 1.6 Combat plugin "
            "finish complete equipment, character and all-items scans before Core request_timeout"
        ),
    }
    names = [name for name in ("d3d12.dll", "nte-core.exe") if name in patches]
    compat["patched_files"] = names
    scopes = [patches[name].get("scope") for name in names if patches[name].get("scope")]
    compat["scope"] = "; ".join(scopes)
    reasons = [patches[name].get("reason") for name in names if patches[name].get("reason")]
    compat["reason"] = "; ".join(reasons)


def apply_to_workspace(patched: bytes) -> None:
    core_hash = sha256(patched)
    (ROOT / "build/native-components/nte-core.exe").write_bytes(patched)

    inventory_identity_path = ROOT / "desktop/inventory/component-identity.json"
    inventory_identity = _load_json(inventory_identity_path)
    inventory_identity["core_sha256"] = core_hash
    _write_json(inventory_identity_path, inventory_identity)

    identity_path = ROOT / "desktop/native/component-identity.json"
    identity = _load_json(identity_path)
    identity["files"]["nte-core.exe"] = core_hash
    _update_local_compat(identity, core_hash)
    _write_json(identity_path, identity)

    manifest_path = ROOT / "build/native-components/component-bundle.json"
    manifest = _load_json(manifest_path)
    manifest["files"]["nte-core.exe"] = core_hash
    manifest.setdefault("file_sizes", {})["nte-core.exe"] = len(patched)
    manifest["local_compat"] = identity["local_compat"]
    _write_json(manifest_path, manifest)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=ROOT / "build/compat-research/backup/nte-core.official-0.4.8.exe",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "build/compat-research/compat-core-v10/nte-core.exe",
    )
    parser.add_argument("--apply", action="store_true", help="replace the local bundle Core and pinned hashes")
    args = parser.parse_args()

    source = args.source.read_bytes()
    if sha256(source) != OFFICIAL_CORE_SHA256:
        candidates = [
            ROOT / "build/compat-research/backup/nte-core.official-0.4.8.exe",
            ROOT / "build/native-components/nte-core.exe",
        ]
        source_path = next(
            (path for path in candidates if path.is_file() and sha256(path.read_bytes()) == OFFICIAL_CORE_SHA256),
            None,
        )
        if source_path is None:
            raise FileNotFoundError("No pinned official 0.4.8 nte-core.exe found; pass --source")
        source = source_path.read_bytes()

    patched = patch_core(source)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(patched)
    print(f"Built {args.output} sha256={sha256(patched)} size={len(patched)}")
    if args.apply:
        apply_to_workspace(patched)
        print("Applied Core, component-bundle.json and component identities")


if __name__ == "__main__":
    main()
