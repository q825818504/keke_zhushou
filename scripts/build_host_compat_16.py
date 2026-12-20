"""Build the local 1.6 compatibility host (d3d12.dll) from pinned 0.4.8 files.

The upstream 0.4.8 host validates one monolithic SdkNativeLayout compiled for
the 1.5 game structures.  On 1.6 that validation fails, so Current() always
returns the unresolved fallback layout and NTE_PluginUser reports
object_domain_not_ready.

This production compatibility host:

* returns a private ready layout (ready=1, serialOffset=16) only to the four
  real SdkNativeLayout::Current call sites used by the read-only snapshot path
  in the pinned User and Combat plugins; the caller gate compares the low 16
  bits of the return address (the loader maps images on 64 KB boundaries and
  no other installed plugin call site shares these residues), so no loader lock
  / GetModuleHandleExW call is made on the hot path;
* leaves every other caller with the original fallback layout untouched;
* performs a one-time in-memory timeout extension in the loaded Combat plugin
  after its first granted call: the two 60-second snapshot loop constants at
  RVA 0x2c064 and 0x39753 become 900000 ms.  The signed plugin files and their
  signatures on disk are never modified;
* replaces the official GetWorld validation walk (GObjects membership checks
  plus VirtualQuery) with two bounded ReadProcessMemory reads along the same
  GEngine -> +0xc88 -> +0x78 chain, failing closed to a null world;
* writes no diagnostic log lines.

The four signed plugin DLLs and their signatures remain byte-for-byte official.
The companion script scripts/build_core_compat_16.py patches the separate
nte-core.exe wait limit from 65 seconds to 900 seconds.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import struct
import sys
from pathlib import Path

import pefile

ROOT = Path(__file__).resolve().parents[1]
VENDOR = ROOT / "build/compat-research/vendor"
if VENDOR.is_dir():
    sys.path.insert(0, str(VENDOR))

OFFICIAL_HOST_SHA256 = "880fb8f28e2c9ebcf0857e66aeed9aa88b30f3e7351ba0f1a57614aaecefc514"
PATCHED_HOST_SHA256 = "979183ee70e8f27824f76d3b5b2b49530a34acf469681750bffb51e77b55018c"
HOST_TIMEOUT_MS = 900_000

STUB = 0x1B3913
VMP_BASE = 0x73FE60
COOKIE_SITE = 0x1D2E7
FALLBACK = 0x2B5C20
LAYOUT = 0x20C750
GHMEX_IAT = 0x1B40F0
VIRTUAL_PROTECT_IAT = 0x1B4158
GET_WORLD = 0x165C30
COMPAT_FLAG1 = 0x20D491
COMPAT_FLAG2 = 0x2B6B8F
ENGINE_CACHE = 0x2C9A70
FAST_GETWORLD = 0x73FF00
VMP_CAVE_END = 0x740000

M = {
    "fallback": 0x6F1B0001,
    "layout": 0x6F1B0007,
    "vp": 0x6F1B000E,
    "compat1": 0x6F1B0011,
    "compat2": 0x6F1B0012,
    "engine": 0x6F1B0013,
}

# Hooked at SdkNativeLayout::Current's stack-cookie load.  The entry stack
# layout matches build_probe9_host.py and was validated in an isolated process.
ASM_CURR = r"""
    sub rsp, 0xA8
    mov qword ptr [rsp + 0x90], rax
    lea rdx, [rip + 0x6F1B0001]
    cmp rax, rdx
    jne L_done
    mov r10, qword ptr [rsp + 0x1C8]
    mov r11d, r10d
    and r11d, 0xFFFF
    cmp r11d, 0xDAA9
    je L_match
    cmp r11d, 0x4DF8
    je L_match
    cmp r11d, 0xC579
    je L_match
    cmp r11d, 0x27C8
    je L_match
    jmp L_done
L_match:
    lea rax, [rip + 0x6F1B0007]
    mov qword ptr [rsp + 0x90], rax
    cmp r11d, 0xC579
    jne L_done
    mov rcx, r10
    sub rcx, 0xC579
    call EXT_PATCH
L_done:
    mov rax, qword ptr [rsp + 0x90]
    add rsp, 0xB0
    mov rcx, qword ptr [rsp + 0x100]
    jmp 0x1d2ef
"""

# Fast GetWorld: two bounded ReadProcessMemory reads instead of the official
# routine's full GObjects membership checks and VirtualQuery probes.
ASM_GETWORLD = r"""
    movzx eax, byte ptr [rip + 0x6F1B0011]
    test eax, eax
    je L_gw_zero
    movzx eax, byte ptr [rip + 0x6F1B0012]
    test eax, eax
    je L_gw_zero
    mov rax, qword ptr [rip + 0x6F1B0013]
    test rax, rax
    jne L_gw_have
    sub rsp, 0x38
    call 0x1679a0
    add rsp, 0x38
    test rax, rax
    je L_gw_zero
L_gw_have:
    sub rsp, 0x38
    lea rcx, [rax + 0xc88]
    mov qword ptr [rsp + 0x20], 0
    lea rdx, [rsp + 0x20]
    mov r8d, 8
    call 0x165b00
    test al, al
    je L_gw_zero_stack
    mov rax, qword ptr [rsp + 0x20]
    test rax, rax
    je L_gw_zero_stack
    lea rcx, [rax + 0x78]
    mov qword ptr [rsp + 0x28], 0
    lea rdx, [rsp + 0x28]
    mov r8d, 8
    call 0x165b00
    test al, al
    je L_gw_zero_stack
    mov rax, qword ptr [rsp + 0x28]
    add rsp, 0x38
    ret
L_gw_zero_stack:
    xor eax, eax
    add rsp, 0x38
    ret
L_gw_zero:
    xor eax, eax
    ret
"""

ASM_VMP = f"""
PATCH_COMBAT:
    cmp word ptr [rcx], 0x5A4D
    jne L_pc_ret
    cmp dword ptr [rcx + 0x2c064], 0xea60
    jne L_pc_ret
    cmp dword ptr [rcx + 0x39753], 0xea60
    jne L_pc_ret
    sub rsp, 0x38
    mov qword ptr [rsp + 0x28], rcx
    lea rax, [rcx + 0x2c000]
    mov qword ptr [rsp + 0x30], rax
    mov rcx, rax
    mov edx, 0xe000
    mov r8d, 0x40
    lea r9, [rsp + 0x20]
    call qword ptr [rip + 0x6F1B000E]
    test eax, eax
    jz L_pc_restore
    mov rcx, qword ptr [rsp + 0x28]
    mov dword ptr [rcx + 0x2c064], {HOST_TIMEOUT_MS:#x}
    mov dword ptr [rcx + 0x39753], {HOST_TIMEOUT_MS:#x}
    mov rcx, qword ptr [rsp + 0x30]
    mov edx, 0xe000
    mov r8d, dword ptr [rsp + 0x20]
    xor r9d, r9d
    call qword ptr [rip + 0x6F1B000E]
L_pc_restore:
    add rsp, 0x38
L_pc_ret:
    ret
"""

_JCC = {
    "je": 0x84,
    "jz": 0x84,
    "jne": 0x85,
    "jnz": 0x85,
    "ja": 0x87,
    "jb": 0x82,
    "jae": 0x83,
    "jbe": 0x86,
    "jl": 0x8C,
    "jge": 0x8D,
    "jg": 0x8F,
    "jle": 0x8E,
}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def asm_with_labels(code: str, addr: int, externals: dict[str, int] | None = None):
    try:
        from keystone import KS_ARCH_X86, KS_MODE_64, Ks
    except ImportError:
        raise RuntimeError("重建宿主需要 keystone-engine：pip install keystone-engine") from None
    ks = Ks(KS_ARCH_X86, KS_MODE_64)
    lines = []
    for raw in code.splitlines():
        line = raw.split(";")[0].strip()
        if line:
            lines.append(line)
    labels: dict[str, int] = {}
    items: list[tuple] = []
    offset = 0
    for line in lines:
        match = re.match(r"^([A-Za-z_][A-Za-z0-9_]*):$", line)
        if match:
            labels[match.group(1)] = addr + offset
            continue
        match = re.match(r"^(jmp|call|j[a-z]+)\s+([A-Za-z_][A-Za-z0-9_]*)$", line)
        if match and (match.group(1) in ("jmp", "call") or match.group(1) in _JCC):
            op, label = match.group(1), match.group(2)
            size = 5 if op in ("jmp", "call") else 6
            items.append((offset, "branch", op, label, size))
            offset += size
            continue
        encoded, _ = ks.asm(line, addr=addr + offset)
        raw_bytes = bytes(encoded)
        items.append((offset, "raw", raw_bytes))
        offset += len(raw_bytes)
    targets = {**(externals or {}), **labels}
    output = bytearray()
    for item in items:
        if item[1] == "raw":
            output += item[2]
            continue
        offset0, _, op, label, size = item
        if label not in targets:
            raise ValueError("unknown label " + label)
        displacement = targets[label] - (addr + offset0 + size)
        if op == "jmp":
            output += b"\xe9" + struct.pack("<i", displacement)
        elif op == "call":
            output += b"\xe8" + struct.pack("<i", displacement)
        else:
            output += bytes([0x0F, _JCC[op]]) + struct.pack("<i", displacement)
    return bytes(output), labels


def patch_markers(buf: bytearray, base: int, targets: dict[str, int]) -> None:
    for name, marker in M.items():
        pattern = struct.pack("<I", marker)
        index = 0
        while True:
            index = buf.find(pattern, index)
            if index < 0:
                break
            if name not in targets:
                raise ValueError("no target for marker " + name)
            buf[index : index + 4] = struct.pack("<i", targets[name] - (base + index + 4))
            index += 4


def build_host(source: bytes) -> bytes:
    if sha256(source) != OFFICIAL_HOST_SHA256:
        raise ValueError("source host is not the pinned official 0.4.8 d3d12.dll")
    pe = pefile.PE(data=source, fast_load=True)
    image = pe.get_memory_mapped_image()
    if image[GET_WORLD : GET_WORLD + 6] != bytes.fromhex("40574883ec50"):
        raise ValueError("GetWorld prologue does not match pinned host")
    for rva, size, label in (
        (STUB, 0xED, ".text stub cave"),
        (VMP_BASE, 0x1A0, ".vmp0 tail cave"),
        (LAYOUT, 0xB0, "private layout cave"),
    ):
        if any(image[rva : rva + size]):
            raise ValueError(f"{label} is not empty")
    for rva, label in (
        (GHMEX_IAT, "GetModuleHandleExW IAT"),
        (VIRTUAL_PROTECT_IAT, "VirtualProtect IAT"),
    ):
        if struct.unpack_from("<Q", image, rva)[0] == 0:
            raise ValueError(f"{label} is empty")

    data = bytearray(source)
    layout = bytearray(0xB0)
    struct.pack_into("<Q", layout, 0x88, 16)
    layout[0xA8] = 1
    layout_off = pe.get_offset_from_rva(LAYOUT)
    data[layout_off : layout_off + len(layout)] = layout

    targets = {
        "fallback": FALLBACK,
        "layout": LAYOUT,
        "vp": VIRTUAL_PROTECT_IAT,
        "compat1": COMPAT_FLAG1,
        "compat2": COMPAT_FLAG2,
        "engine": ENGINE_CACHE,
    }
    vmp, labels = asm_with_labels(ASM_VMP, VMP_BASE)
    if len(vmp) > FAST_GETWORLD - VMP_BASE:
        raise ValueError(f".vmp0 helper block overlaps fast GetWorld: {len(vmp):#x}")
    vmp_patched = bytearray(vmp)
    patch_markers(vmp_patched, VMP_BASE, targets)
    off = pe.get_offset_from_rva(VMP_BASE)
    data[off : off + len(vmp_patched)] = vmp_patched

    gw, _ = asm_with_labels(ASM_GETWORLD, FAST_GETWORLD)
    if FAST_GETWORLD + len(gw) > VMP_CAVE_END:
        raise ValueError(f"fast GetWorld block too large: {len(gw):#x}")
    gw_patched = bytearray(gw)
    patch_markers(gw_patched, FAST_GETWORLD, targets)
    off = pe.get_offset_from_rva(FAST_GETWORLD)
    data[off : off + len(gw_patched)] = gw_patched

    gw_off = pe.get_offset_from_rva(GET_WORLD)
    if data[gw_off : gw_off + 6] != bytes.fromhex("40574883ec50"):
        raise ValueError("GetWorld prologue does not match pinned host before patching")
    data[gw_off : gw_off + 5] = b"\xe9" + struct.pack("<i", FAST_GETWORLD - (GET_WORLD + 5))

    curr, _ = asm_with_labels(ASM_CURR, STUB, {"EXT_PATCH": labels["PATCH_COMBAT"]})
    if len(curr) > 0xED:
        raise ValueError(f".text Current stub too large: {len(curr):#x}")
    curr_patched = bytearray(curr)
    patch_markers(curr_patched, STUB, targets)
    off = pe.get_offset_from_rva(STUB)
    data[off : off + len(curr_patched)] = curr_patched

    cookie_off = pe.get_offset_from_rva(COOKIE_SITE)
    if data[cookie_off : cookie_off + 8] != bytes.fromhex("488b8c2400010000"):
        raise ValueError("SdkNativeLayout::Current stack-cookie load does not match pinned host")
    data[cookie_off : cookie_off + 8] = (
        b"\xe8" + struct.pack("<i", STUB - (COOKIE_SITE + 5)) + b"\x90" * 3
    )
    result = bytes(data)
    if PATCHED_HOST_SHA256 and sha256(result) != PATCHED_HOST_SHA256:
        raise ValueError("patched host SHA-256 mismatch")
    return result


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json(path: Path, value: dict) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _update_local_compat(identity: dict, host_hash: str) -> None:
    compat = identity.setdefault("local_compat", {})
    patches = compat.setdefault("patches", {})
    compat.setdefault("game_version", "1.6")
    compat.setdefault("target", "0.4.8")
    compat["patched_file"] = "d3d12.dll"
    compat["original_sha256"] = OFFICIAL_HOST_SHA256
    compat["patched_sha256"] = host_hash
    patches["d3d12.dll"] = {
        "original_sha256": OFFICIAL_HOST_SHA256,
        "patched_sha256": host_hash,
        "scope": (
            "NTE_PluginUser/NTE_PluginCombat read-only snapshot layout + 900s Combat snapshot timeout in loaded module + "
            "low-16-bit caller gate for SdkNativeLayout::Current + direct engine-chain GetWorld fast path"
        ),
        "reason": (
            "1.6 SdkNativeLayout compatibility at the four pinned snapshot Current() call sites; "
            "caller recognition by 16-bit return-address residue (verified collision-free across the installed plugins) "
            "instead of GetModuleHandleExW; GetWorld reads GEngine+0xc88 then +0x78 through the host's bounded "
            "ReadProcessMemory helper instead of full GObjects membership checks and VirtualQuery; "
            f"one-time VirtualProtect on the two loaded Combat timeout immediates (60000 -> {HOST_TIMEOUT_MS} ms), "
            "signed plugin files and signatures on disk unchanged"
        ),
    }
    names = [name for name in ("d3d12.dll", "nte-core.exe") if name in patches]
    compat["patched_files"] = names
    scopes = [patches[name].get("scope") for name in names if patches[name].get("scope")]
    compat["scope"] = "; ".join(scopes)
    reasons = [patches[name].get("reason") for name in names if patches[name].get("reason")]
    compat["reason"] = "; ".join(reasons)


def apply_to_workspace(patched: bytes) -> None:
    identity_path = ROOT / "desktop/native/component-identity.json"
    manifest_path = ROOT / "build/native-components/component-bundle.json"
    bundle_host = ROOT / "build/native-components/d3d12.dll"

    identity = _load_json(identity_path)
    old_host = identity["files"]["d3d12.dll"]
    host_hash = sha256(patched)
    if old_host != host_hash:
        old_deployment = {name: identity["files"][name] for name in identity["deployment"]}
        previous = identity.setdefault("previous_deployments", [])
        if old_deployment not in previous:
            previous.append(old_deployment)
    identity["files"]["d3d12.dll"] = host_hash
    _update_local_compat(identity, host_hash)
    _write_json(identity_path, identity)

    bundle_host.write_bytes(patched)
    manifest = _load_json(manifest_path)
    manifest["files"]["d3d12.dll"] = host_hash
    manifest.setdefault("file_sizes", {})["d3d12.dll"] = len(patched)
    manifest["local_compat"] = identity["local_compat"]
    _write_json(manifest_path, manifest)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=ROOT / "build/compat-research/backup/d3d12.official-0.4.8.dll",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "build/compat-research/compat-host-v11/d3d12.dll",
    )
    parser.add_argument("--apply", action="store_true", help="replace the local bundle host and pinned identity")
    args = parser.parse_args()

    source = args.source.read_bytes()
    if sha256(source) != OFFICIAL_HOST_SHA256:
        candidates = [
            ROOT / "build/compat-research/backup/d3d12.official-0.4.8.dll",
            ROOT / "build/native-components/d3d12.dll",
        ]
        source_path = next(
            (path for path in candidates if path.is_file() and sha256(path.read_bytes()) == OFFICIAL_HOST_SHA256),
            None,
        )
        if source_path is None:
            raise FileNotFoundError("No pinned official 0.4.8 d3d12.dll found; pass --source")
        source = source_path.read_bytes()

    patched = build_host(source)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(patched)
    print(f"Built {args.output} sha256={sha256(patched)} size={len(patched)}")
    if args.apply:
        apply_to_workspace(patched)
        print("Applied host, component-bundle.json and component-identity.json")


if __name__ == "__main__":
    main()
