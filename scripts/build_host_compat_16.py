"""Build the local 1.6 adapter host (d3d12.dll) from pinned 0.4.8 files.

Game 1.6 changed several UE structure layouts, so the upstream 0.4.8 host's
monolithic SdkNativeLayout validation (compiled for 1.5) no longer passes and
the read-only snapshot paths report object_domain_not_ready.

This 1.6 adapter host:

* serves the pinned 1.6 layout profile (ready, serialOffset=16) only to the four
  read-only SdkNativeLayout::Current entry points of the pinned User and Combat
  plugins, identified by their pinned RVA inside the caller's module image, and
  only when the live 1.6 engine-chain check resolves a world (fail closed);
* leaves other callers on the upstream layout;
* applies the 1.6 wait budget to the loaded Combat plugin on its first granted
  snapshot call (two snapshot loop constants 60000 -> 900000 ms); signed
  plugin files and signatures on disk remain unchanged;
* follows the 1.6 engine chain (GEngine -> +0xc88 -> +0x78) in GetWorld with
  two bounded reads, failing closed to a null world;
* publishes the live public account UID (PlayerState + 0x488) to
  keke_uid.txt beside HTGame.exe at a throttled interval when GetWorld
  resolves a world, using the same static 1.6 object-chain offsets.

The four signed plugin DLLs and their signatures remain byte-for-byte official.
The companion script scripts/build_core_compat_16.py raises the separate
nte-core.exe wait budget from 65 seconds to 900 seconds.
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
VENDOR = ROOT / "build/native-tools/vendor"
if VENDOR.is_dir():
    sys.path.insert(0, str(VENDOR))

OFFICIAL_HOST_SHA256 = "880fb8f28e2c9ebcf0857e66aeed9aa88b30f3e7351ba0f1a57614aaecefc514"
PATCHED_HOST_SHA256 = "658cd9a4f80b6c94f3578c893142ff58c3cba5604046aa626aeeadb59a22b8ff"
HOST_TIMEOUT_MS = 900_000
UID_INTERVAL_MS = 2_500
PLAYER_STATE_OFFSET = 0x2D0
ROLE_ID_OFFSET = 0x488

STUB = 0x1B3913
UID_CAPTURE = 0x742000
UID_CAPTURE_END = 0x743000
VMP_BASE = 0x73FE60
COOKIE_SITE = 0x1D2E7
FALLBACK = 0x2B5C20
LAYOUT = 0x20C750
GHMEX_IAT = 0x1B40F0
VIRTUAL_PROTECT_IAT = 0x1B4158
GET_MODULE_FILE_NAME_IAT = 0x1B4000
CREATE_FILE_IAT = 0x1B4048
CLOSE_HANDLE_IAT = 0x1B4078
GET_CURRENT_PROCESS_ID_IAT = 0x1B4090
GET_TICK_COUNT_IAT = 0x1B40D0
WRITE_FILE_IAT = 0x1B4170
GET_SYSTEM_TIME_AS_FILETIME_IAT = 0x1B42C8
GET_WORLD = 0x165C30
COMPAT_FLAG1 = 0x20D491
COMPAT_FLAG2 = 0x2B6B8F
ENGINE_CACHE = 0x2C9A70
# Last-tick scratch slot in the unused tail of the writable .detourd section.
# .detourd maps 0x200 raw bytes though its VirtualSize is only 0x18.
UID_STATE = 0x2EF100
FAST_GETWORLD = 0x73FF00
VMP_CAVE_END = 0x740000

M = {
    "fallback": 0x6F1B0001,
    "layout": 0x6F1B0007,
    "vp": 0x6F1B000E,
    "compat1": 0x6F1B0011,
    "compat2": 0x6F1B0012,
    "engine": 0x6F1B0013,
    "uid_state": 0x6F1B0014,
    "getmfn": 0x6F1B0015,
    "createfile": 0x6F1B0016,
    "writefile": 0x6F1B0017,
    "closehandle": 0x6F1B0018,
    "gettick": 0x6F1B0019,
    "getpid": 0x6F1B001A,
    "getft": 0x6F1B001B,
}

# Entry hook at SdkNativeLayout::Current's stack-cookie load. The entry stack
# layout matches the pinned 0.4.8 host and was verified in an isolated process.
ASM_CURR = r"""
    sub rsp, 0xA8
    lea rdx, [rip + 0x6F1B0001]
    cmp rax, rdx
    jne L_epilogue
    mov r10, qword ptr [rsp + 0x1C8]
    mov rdx, r10
    and rdx, -0x10000
    mov ecx, 128
L_scan:
    cmp word ptr [rdx], 0x5A4D
    je L_found
    sub rdx, 0x10000
    dec ecx
    jnz L_scan
    jmp L_fail
L_found:
    mov rcx, r10
    sub rcx, rdx
    cmp ecx, 0xDAA9
    je L_validate
    cmp ecx, 0x14DF8
    je L_validate
    cmp ecx, 0xC579
    je L_validate
    cmp ecx, 0x127C8
    je L_validate
    jmp L_fail
L_validate:
    mov qword ptr [rsp + 0x78], rdx
    call 0x73FF00
    test rax, rax
    je L_fail
    mov rdx, qword ptr [rsp + 0x78]
    mov r10, qword ptr [rsp + 0x1C8]
    mov rcx, r10
    sub rcx, rdx
    cmp ecx, 0xC579
    jne L_grant
    mov rcx, rdx
    call EXT_PATCH
L_grant:
    lea rax, [rip + 0x6F1B0007]
    jmp L_epilogue
L_fail:
    lea rax, [rip + 0x6F1B0001]
L_epilogue:
    add rsp, 0xB0
    mov rcx, qword ptr [rsp + 0x100]
    jmp 0x1d2ef
"""

# 1.6 GetWorld path: two bounded reads along the 1.6 engine chain, failing
# closed to a null world.
ASM_GETWORLD = f"""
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
    test rax, rax
    je L_gw_zero_stack
    mov rcx, rax
    call {UID_CAPTURE:#x}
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

# Host-side UID publication. GetWorld calls this only after the 1.6 engine
# chain resolves a world. The chain is fully bounded through the host's
# ReadProcessMemory wrapper and stops on the first invalid pointer/read.
ASM_UID = f"""
    sub rsp, 0x508
    mov qword ptr [rsp + 0x40], rcx
    call qword ptr [rip + 0x6F1B0019]
    mov rdx, qword ptr [rip + 0x6F1B0014]
    test rdx, rdx
    je L_uid_due
    mov rcx, rax
    sub rcx, rdx
    cmp rcx, {UID_INTERVAL_MS}
    jb L_uid_return
L_uid_due:
    mov qword ptr [rip + 0x6F1B0014], rax

    mov rax, qword ptr [rsp + 0x40]
    lea rcx, [rax + 0x230]
    lea rdx, [rsp + 0x48]
    mov r8d, 8
    call 0x165B00
    test al, al
    je L_uid_return
    mov rax, qword ptr [rsp + 0x48]
    test rax, rax
    je L_uid_return

    lea rcx, [rax + 0x38]
    lea rdx, [rsp + 0x50]
    mov r8d, 0x10
    call 0x165B00
    test al, al
    je L_uid_return
    mov eax, dword ptr [rsp + 0x58]
    test eax, eax
    jle L_uid_return
    mov edx, dword ptr [rsp + 0x5c]
    cmp edx, eax
    jl L_uid_return
    mov rcx, qword ptr [rsp + 0x50]
    test rcx, rcx
    je L_uid_return
    lea rdx, [rsp + 0x60]
    mov r8d, 8
    call 0x165B00
    test al, al
    je L_uid_return
    mov rax, qword ptr [rsp + 0x60]
    test rax, rax
    je L_uid_return

    lea rcx, [rax + 0x30]
    lea rdx, [rsp + 0x68]
    mov r8d, 8
    call 0x165B00
    test al, al
    je L_uid_return
    mov rax, qword ptr [rsp + 0x68]
    test rax, rax
    je L_uid_return

    lea rcx, [rax + {PLAYER_STATE_OFFSET:#x}]
    lea rdx, [rsp + 0x70]
    mov r8d, 8
    call 0x165B00
    test al, al
    je L_uid_return
    mov rax, qword ptr [rsp + 0x70]
    test rax, rax
    je L_uid_return

    lea rcx, [rax + {ROLE_ID_OFFSET:#x}]
    lea rdx, [rsp + 0x78]
    mov r8d, 8
    call 0x165B00
    test al, al
    je L_uid_return
    mov rax, qword ptr [rsp + 0x78]
    cmp rax, 10000000
    jb L_uid_return

    xor ecx, ecx
    lea rdx, [rsp + 0x100]
    mov r8d, 0x200
    call qword ptr [rip + 0x6F1B0015]
    test eax, eax
    je L_uid_return
    cmp eax, 480
    jae L_uid_return
    lea r9, [rsp + 0x100]
    mov ecx, eax
L_uid_find_slash:
    test ecx, ecx
    je L_uid_return
    dec ecx
    mov eax, ecx
    shl eax, 1
    cmp word ptr [r9 + rax], 0x5c
    jne L_uid_find_slash
    lea r8, [r9 + rax + 2]
    movabs r10, 0x0065006b0065006b
    mov qword ptr [r8], r10
    movabs r10, 0x006400690075005f
    mov qword ptr [r8 + 8], r10
    movabs r10, 0x007400780074002e
    mov qword ptr [r8 + 16], r10
    mov qword ptr [r8 + 24], 0

    call qword ptr [rip + 0x6F1B001A]
    mov dword ptr [rsp + 0x88], eax
    lea rcx, [rsp + 0x90]
    call qword ptr [rip + 0x6F1B001B]

    mov dword ptr [rsp + 0xa8], 0x3d646975
    mov r10, qword ptr [rsp + 0x78]
    lea r8, [rsp + 0x100]
    xor ecx, ecx
L_uid_decimal:
    mov rax, r10
    xor edx, edx
    mov r9d, 10
    div r9
    add dl, 0x30
    dec r8
    mov byte ptr [r8], dl
    inc ecx
    mov r10, rax
    test r10, r10
    jnz L_uid_decimal
    lea r9, [rsp + 0xac]
L_uid_copy_digits:
    mov al, byte ptr [r8]
    mov byte ptr [r9], al
    inc r8
    inc r9
    dec ecx
    jnz L_uid_copy_digits

    mov dword ptr [r9], 0x64697020
    mov byte ptr [r9 + 4], 0x3d
    add r9, 5
    mov r10d, dword ptr [rsp + 0x88]
    mov r8d, 28
L_uid_pid_hex:
    mov eax, r10d
    mov ecx, r8d
    shr eax, cl
    and eax, 0xf
    lea edx, [rax + 0x30]
    cmp eax, 10
    jb L_uid_pid_digit
    add edx, 0x27
L_uid_pid_digit:
    mov byte ptr [r9], dl
    inc r9
    sub r8d, 4
    jns L_uid_pid_hex

    mov dword ptr [r9], 0x3d746620
    add r9, 4
    mov r10, qword ptr [rsp + 0x90]
    mov r8d, 60
L_uid_ft_hex:
    mov rax, r10
    mov ecx, r8d
    shr rax, cl
    and eax, 0xf
    lea edx, [rax + 0x30]
    cmp eax, 10
    jb L_uid_ft_digit
    add edx, 0x27
L_uid_ft_digit:
    mov byte ptr [r9], dl
    inc r9
    sub r8d, 4
    jns L_uid_ft_hex
    mov byte ptr [r9], 0x0a
    inc r9
    lea rax, [rsp + 0xa8]
    mov rdx, r9
    sub rdx, rax
    mov dword ptr [rsp + 0x48], edx

    mov qword ptr [rsp + 0x20], 2
    mov qword ptr [rsp + 0x28], 0x80
    mov qword ptr [rsp + 0x30], 0
    lea rcx, [rsp + 0x100]
    mov edx, 0x40000000
    mov r8d, 1
    xor r9d, r9d
    call qword ptr [rip + 0x6F1B0016]
    cmp rax, -1
    je L_uid_return
    mov qword ptr [rsp + 0x98], rax
    mov qword ptr [rsp + 0x20], 0
    mov rcx, rax
    lea rdx, [rsp + 0xa8]
    mov r8d, dword ptr [rsp + 0x48]
    lea r9, [rsp + 0xa0]
    call qword ptr [rip + 0x6F1B0017]
    mov rcx, qword ptr [rsp + 0x98]
    call qword ptr [rip + 0x6F1B0018]
L_uid_return:
    add rsp, 0x508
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
    "js": 0x88,
    "jns": 0x89,
}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def asm_with_labels(code: str, addr: int, externals: dict[str, int] | None = None, short: bool = False):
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
    items: list[dict] = []
    for line in lines:
        match = re.match(r"^([A-Za-z_][A-Za-z0-9_]*):$", line)
        if match:
            items.append({"kind": "label", "name": match.group(1)})
            continue
        match = re.match(r"^(jmp|call|j[a-z]+)\s+([A-Za-z_][A-Za-z0-9_]*)$", line)
        if match and (match.group(1) in ("jmp", "call") or match.group(1) in _JCC):
            op, label = match.group(1), match.group(2)
            size = 5 if op in ("jmp", "call") else 6
            items.append({"kind": "branch", "op": op, "label": label, "size": size})
            continue
        items.append({"kind": "raw", "line": line, "bytes": b""})
    if short:
        for item in items:
            if item["kind"] == "branch" and item["op"] != "call":
                item["size"] = 2
    labels: dict[str, int] = {}
    for _ in range(60 if short else 1):
        offset = 0
        labels = {}
        for item in items:
            if item["kind"] == "label":
                labels[item["name"]] = addr + offset
            elif item["kind"] == "branch":
                offset += item["size"]
            else:
                encoded, _ = ks.asm(item["line"], addr=addr + offset)
                item["bytes"] = bytes(encoded)
                offset += len(item["bytes"])
        if not short:
            break
        changed = False
        offset = 0
        for item in items:
            if item["kind"] == "raw":
                offset += len(item["bytes"])
                continue
            if item["kind"] == "label":
                continue
            target = (externals or {}).get(item["label"], labels.get(item["label"]))
            if target is None:
                raise ValueError("unknown label " + item["label"])
            displacement = target - (addr + offset + item["size"])
            if item["op"] != "call":
                if item["size"] == 2 and not -128 <= displacement <= 127:
                    item["size"] = 5 if item["op"] == "jmp" else 6
                    changed = True
                elif item["size"] > 2 and -128 <= displacement <= 127:
                    item["size"] = 2
                    changed = True
            offset += item["size"]
        if not changed:
            break
    output = bytearray()
    offset = 0
    for item in items:
        if item["kind"] == "label":
            continue
        if item["kind"] == "raw":
            output += item["bytes"]
            offset += len(item["bytes"])
            continue
        target = (externals or {}).get(item["label"], labels.get(item["label"]))
        if target is None:
            raise ValueError("unknown label " + item["label"])
        displacement = target - (addr + offset + item["size"])
        if item["size"] == 2:
            output.append(0xEB if item["op"] == "jmp" else (0x70 | (_JCC[item["op"]] & 0x0F)))
            output.append(displacement & 0xFF)
        elif item["op"] == "jmp":
            output += b"\xe9" + struct.pack("<i", displacement)
        elif item["op"] == "call":
            output += b"\xe8" + struct.pack("<i", displacement)
        else:
            output += bytes([0x0F, _JCC[item["op"]]]) + struct.pack("<i", displacement)
        offset += item["size"]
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


def append_code_section(data: bytearray, rva: int, payload: bytes) -> int:
    if len(data) < 0x400 or data[:2] != b"MZ":
        raise ValueError("source host is not a PE image")
    e_lfanew = struct.unpack_from("<I", data, 0x3C)[0]
    if data[e_lfanew : e_lfanew + 4] != b"PE\0\0":
        raise ValueError("source host PE signature mismatch")
    sections = struct.unpack_from("<H", data, e_lfanew + 6)[0]
    optional_size = struct.unpack_from("<H", data, e_lfanew + 20)[0]
    optional = e_lfanew + 24
    if struct.unpack_from("<H", data, optional)[0] != 0x20B:
        raise ValueError("source host is not PE32+")
    file_alignment = struct.unpack_from("<I", data, optional + 36)[0]
    section_alignment = struct.unpack_from("<I", data, optional + 32)[0]
    size_headers = struct.unpack_from("<I", data, optional + 60)[0]
    size_image = struct.unpack_from("<I", data, optional + 56)[0]
    size_code = struct.unpack_from("<I", data, optional + 4)[0]
    table = optional + optional_size
    new_header = table + sections * 40
    if new_header + 40 > size_headers:
        raise ValueError("PE header has no room for the host UID section")
    next_rva = 0
    for index in range(sections):
        entry = table + index * 40
        virtual_size, virtual_address, raw_size = struct.unpack_from("<III", data, entry + 8)
        span = max(virtual_size, raw_size)
        span = (span + section_alignment - 1) & ~(section_alignment - 1)
        next_rva = max(next_rva, virtual_address + span)
    if rva != next_rva:
        raise ValueError(f"host UID section RVA mismatch: {next_rva:#x} != {rva:#x}")
    virtual_size = (len(payload) + section_alignment - 1) & ~(section_alignment - 1)
    raw_size = (len(payload) + file_alignment - 1) & ~(file_alignment - 1)
    raw_pointer = (len(data) + file_alignment - 1) & ~(file_alignment - 1)
    if raw_size != len(payload):
        payload = payload + b"\0" * (raw_size - len(payload))
    if raw_pointer > len(data):
        data.extend(b"\0" * (raw_pointer - len(data)))
    data.extend(payload)
    entry = bytearray(40)
    entry[:8] = b".keke\0\0\0"
    struct.pack_into("<IIIIIIHHI", entry, 8, virtual_size, rva, raw_size, raw_pointer,
                     0, 0, 0, 0, 0x60000020)
    data[new_header : new_header + 40] = entry
    struct.pack_into("<H", data, e_lfanew + 6, sections + 1)
    struct.pack_into("<I", data, optional + 4, size_code + virtual_size)
    struct.pack_into("<I", data, optional + 56, max(size_image, rva + virtual_size))
    return raw_pointer


def build_host(source: bytes) -> bytes:
    if sha256(source) != OFFICIAL_HOST_SHA256:
        raise ValueError("source host is not the pinned official 0.4.8 d3d12.dll")
    pe = pefile.PE(data=source, fast_load=True)
    image = pe.get_memory_mapped_image()
    state_section = next(
        (
            section
            for section in pe.sections
            if section.VirtualAddress
            <= UID_STATE
            < section.VirtualAddress + max(section.Misc_VirtualSize, section.SizeOfRawData)
        ),
        None,
    )
    if state_section is None:
        raise ValueError("UID state slot is outside the host image")
    if not state_section.Characteristics & 0x80000000:
        raise ValueError("UID state slot must be in a writable section")
    if state_section.Characteristics & 0x20000000:
        raise ValueError("UID state slot must not be in an executable section")
    if image[UID_STATE : UID_STATE + 8] != b"\0" * 8:
        raise ValueError("UID state slot is not empty")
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
        (GET_MODULE_FILE_NAME_IAT, "GetModuleFileNameW IAT"),
        (CREATE_FILE_IAT, "CreateFileW IAT"),
        (CLOSE_HANDLE_IAT, "CloseHandle IAT"),
        (GET_CURRENT_PROCESS_ID_IAT, "GetCurrentProcessId IAT"),
        (GET_TICK_COUNT_IAT, "GetTickCount64 IAT"),
        (WRITE_FILE_IAT, "WriteFile IAT"),
        (GET_SYSTEM_TIME_AS_FILETIME_IAT, "GetSystemTimeAsFileTime IAT"),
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
        "uid_state": UID_STATE,
        "getmfn": GET_MODULE_FILE_NAME_IAT,
        "createfile": CREATE_FILE_IAT,
        "writefile": WRITE_FILE_IAT,
        "closehandle": CLOSE_HANDLE_IAT,
        "gettick": GET_TICK_COUNT_IAT,
        "getpid": GET_CURRENT_PROCESS_ID_IAT,
        "getft": GET_SYSTEM_TIME_AS_FILETIME_IAT,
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

    uid, _ = asm_with_labels(ASM_UID, UID_CAPTURE)
    if len(uid) > UID_CAPTURE_END - UID_CAPTURE:
        raise ValueError(f"UID capture block too large: {len(uid):#x}")
    uid_patched = bytearray(uid)
    patch_markers(uid_patched, UID_CAPTURE, targets)
    uid_offset = append_code_section(data, UID_CAPTURE, bytes(uid_patched))
    data[uid_offset : uid_offset + len(uid_patched)] = uid_patched

    gw_off = pe.get_offset_from_rva(GET_WORLD)
    if data[gw_off : gw_off + 6] != bytes.fromhex("40574883ec50"):
        raise ValueError("GetWorld prologue does not match pinned host before patching")
    data[gw_off : gw_off + 5] = b"\xe9" + struct.pack("<i", FAST_GETWORLD - (GET_WORLD + 5))

    curr, _ = asm_with_labels(ASM_CURR, STUB, {"EXT_PATCH": labels["PATCH_COMBAT"]}, short=True)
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


def _update_platform_profile(identity: dict, host_hash: str) -> None:
    profile = identity.setdefault("platform_profile", {})
    adapted = profile.setdefault("adapted", {})
    profile.setdefault("game_version", "1.6")
    profile.setdefault("target", "0.4.8")
    profile["adapted_file"] = "d3d12.dll"
    profile["original_sha256"] = OFFICIAL_HOST_SHA256
    profile["adapted_sha256"] = host_hash
    adapted["d3d12.dll"] = {
        "original_sha256": OFFICIAL_HOST_SHA256,
        "adapted_sha256": host_hash,
        "scope": "1.6 snapshot layout profile, 900s wait budget and host-side UID publication in d3d12.dll",
        "reason": (
            "Game 1.6 changed several UE structure layouts, so the upstream 0.4.8 monolithic layout validation no "
            "longer applies to the read-only snapshot paths. The 1.6 adapter identifies the four read-only snapshot "
            "entry points by their pinned RVA inside the plugin image, serves the pinned 1.6 layout profile only after "
            "the live 1.6 engine-chain check resolves a world (fail closed), and shares a 900-second wait budget with "
            "the loaded Combat plugin so complete 1.6 scans can finish. Signed plugin files and signatures on disk are "
            "unchanged. The same host follows the bounded 1.6 PlayerController/PlayerState chain and publishes the "
            "logged-in account UID with its process id and timestamp to keke_uid.txt beside HTGame.exe for local "
            "freshness-checked reads."
        ),
    }
    names = [name for name in ("d3d12.dll", "nte-core.exe") if name in adapted]
    profile["adapted_files"] = names
    scopes = [adapted[name].get("scope") for name in names if adapted[name].get("scope")]
    profile["scope"] = "; ".join(scopes)
    reasons = [adapted[name].get("reason") for name in names if adapted[name].get("reason")]
    profile["reason"] = "; ".join(reasons)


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
    _update_platform_profile(identity, host_hash)
    _write_json(identity_path, identity)

    bundle_host.write_bytes(patched)
    manifest = _load_json(manifest_path)
    manifest["files"]["d3d12.dll"] = host_hash
    manifest.setdefault("file_sizes", {})["d3d12.dll"] = len(patched)
    manifest["platform_profile"] = identity["platform_profile"]
    _write_json(manifest_path, manifest)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=ROOT / "build/native-official-0.4.8/d3d12.dll",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "build/native-adapter-host/d3d12.dll",
    )
    parser.add_argument("--apply", action="store_true", help="replace the local bundle host and pinned identity")
    args = parser.parse_args()

    source = args.source.read_bytes()
    if sha256(source) != OFFICIAL_HOST_SHA256:
        candidates = [
            ROOT / "build/native-official-0.4.8/d3d12.dll",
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
