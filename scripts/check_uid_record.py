"""Validate the host-published keke_uid.txt reader and freshness checks."""
from __future__ import annotations

import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "desktop"))

from inventory.account_uid_reader import (  # noqa: E402
    MAX_RECORD_BYTES,
    MAX_UID_AGE_SECONDS,
    _FILETIME_TICKS,
    _InvalidRecord,
    _filetime_now,
    parse_record,
    read_uid,
)


def record(uid="123456789012", pid=0x3039, ft=0, suffix="\n"):
    return f"uid={uid} pid={pid:08x} ft={ft:016x}{suffix}".encode("ascii")


class UidRecordTests(unittest.TestCase):
    def setUp(self):
        self.pid = 0x3039
        self.now = 133500000000000000

    def test_valid_record_and_freshness_boundaries(self):
        self.assertEqual(
            parse_record(record(ft=self.now), self.pid, self.now),
            ("123456789012", 0.0),
        )
        self.assertEqual(
            parse_record(record(ft=self.now - 10 * _FILETIME_TICKS), self.pid, self.now),
            ("123456789012", 10.0),
        )
        self.assertEqual(
            parse_record(record(ft=self.now + _FILETIME_TICKS), self.pid, self.now),
            ("123456789012", 0.0),
        )
        with self.assertRaisesRegex(_InvalidRecord, "已过期"):
            parse_record(record(ft=self.now - (MAX_UID_AGE_SECONDS + 1) * _FILETIME_TICKS), self.pid, self.now)
        with self.assertRaisesRegex(_InvalidRecord, "晚于当前时间"):
            parse_record(record(ft=self.now + 5 * _FILETIME_TICKS), self.pid, self.now)

    def test_rejects_wrong_process_or_malformed_content(self):
        cases = [
            (record(pid=0x303A, ft=self.now), "不属于当前游戏进程"),
            (record(ft=self.now, suffix="\nsecond=1\n"), "多余行"),
            (record(uid="1234567", ft=self.now), "格式无效"),
            (record(uid="123456789012345678901", ft=self.now), "格式无效"),
            (record(uid="18446744073709551616", ft=self.now), "UID 字段无效"),
            (b"", "文件为空"),
            (b"uid=123456789012 pid=00003039 ft=0000\n", "格式无效"),
            (b"\xff" * 32, "非 ASCII"),
            (b"x" * (MAX_RECORD_BYTES + 1), "大小限制"),
        ]
        for data, message in cases:
            with self.subTest(data=data[:80]):
                with self.assertRaisesRegex(_InvalidRecord, message):
                    parse_record(data, self.pid, self.now)

    def test_accepts_crlf_and_no_trailing_newline(self):
        self.assertEqual(
            parse_record(record(ft=self.now, suffix="\r\n"), self.pid, self.now)[0],
            "123456789012",
        )
        self.assertEqual(
            parse_record(record(ft=self.now, suffix=""), self.pid, self.now)[0],
            "123456789012",
        )

    def test_read_uid_reads_fresh_file_without_logging_raw_uid(self):
        uid = "123456789012"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "HTGame.exe").write_bytes(b"")
            (root / "keke_uid.txt").write_bytes(record(uid=uid, pid=os.getpid(), ft=_filetime_now()))
            with patch("diagnostics.event") as event:
                self.assertEqual(read_uid(os.getpid(), directory=str(root / "HTGame.exe")), uid)
            logged = repr(event.call_args_list)
            self.assertIn("UID发布记录校验通过", logged)
            self.assertNotIn(uid, logged)

    def test_read_uid_rejects_missing_stale_and_invalid_pid(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "HTGame.exe").write_bytes(b"")
            with self.assertRaisesRegex(RuntimeError, "keke_uid.txt"):
                read_uid(os.getpid(), directory=tmp)
            (root / "keke_uid.txt").write_bytes(
                record(pid=os.getpid(), ft=_filetime_now() - (MAX_UID_AGE_SECONDS + 1) * _FILETIME_TICKS)
            )
            with self.assertRaisesRegex(RuntimeError, "已过期"):
                read_uid(os.getpid(), directory=tmp)
        for pid in (None, True, 0, -1, 0x100000000, "123"):
            with self.subTest(pid=pid), self.assertRaisesRegex(ValueError, "游戏进程无效"):
                read_uid(pid, directory="unused")


if __name__ == "__main__":
    unittest.main(verbosity=2)
