"""Apply verified damage percentages from the public 异环信息站 skill tables.

Only matched rows in the raw Chinese Everness records are updated. The tables
cover levels 1–11 (1–10 for QTE). Higher levels keep Everness precision.
"""
from __future__ import annotations

import ast
from decimal import Decimal
import re
from urllib.parse import quote
from urllib.request import Request, urlopen

URLS = {"1074": "https://www.ntestation.com/Exe", "1078": "https://www.ntestation.com/" + quote("妮夏")}
NAMES = {"1074": "Exe", "1078": "Nitsa"}
AWAKENING_5 = "觉醒5「数字残像」的额外伤害倍率"

# Everness names -> widget columns, in the order of the numbered placeholders.
# Entries outside this mapping (cooldowns, energy, buffs, etc.) stay untouched.
COLUMNS = {
    "ExeMelee": {
        "「普通攻击：物理层侵入」一段伤害倍率": ["普通攻击1"],
        "「普通攻击：物理层侵入」二段伤害倍率": ["普通攻击2"],
        "「普通攻击：物理层侵入」三段伤害倍率": ["普通攻击3"],
        "「普通攻击：物理层侵入」四段伤害倍率": ["Melee4", "Melee4_1", "Melee4_2"],
        "「普通攻击：物理层侵入」五段伤害倍率": ["普通攻击5"],
        "下落伤害倍率": ["下落伤害"],
        "分支伤害倍率": ["分支攻击"],
        "「零延迟响应」倍率": ["极限反击"],
        "「数字残像」伤害倍率": ["「数字残像」攻击倍率"],
    },
    "ExeSkill": {"伤害倍率": ["Skill", "Skill1"]},
    "ExeUltraSkill": {"「极轨终结：失配拓扑」伤害倍率": ["UltraSkill1", "UltraSkill2"]},
    "ExeQTE": {"伤害倍率": ["援护技"]},
    "NitsaMelee": {
        "「封锁」一段伤害倍率及获得的「逸散思绪」": ["普通攻击1", "普通攻击1_1"],
        "「封锁」二段伤害倍率及获得的「逸散思绪」": ["普通攻击2", "普通攻击2_1"],
        "「封锁」三段伤害倍率及获得的「逸散思绪」": ["普通攻击3"],
        "「封锁」三段伤害倍率（心灵）及获得的「逸散思绪」": ["普通攻击3（心灵）"],
        "「封锁」四段伤害倍率及获得的「逸散思绪」": ["普通攻击4", "普通攻击4_1"],
        "「封锁」四段伤害倍率（心灵）及获得的「逸散思绪」": ["普通攻击4（心灵）"],
        "「封锁」五段伤害倍率及获得的「逸散思绪」": ["普通攻击5"],
        "「封锁」五段伤害倍率（心灵）及获得的「逸散思绪」": ["普通攻击5（心灵）"],
        "下落伤害倍率及获得的「逸散思绪」": ["下落伤害"],
        "极限反击倍率及获得的「逸散思绪」": ["极限反击"],
    },
    "NitsaSkill": {
        "「诱发恐惧」伤害倍率及获得的「逸散思绪」": ["诱发恐惧1", "诱发恐惧2", "诱发恐惧3", "诱发恐惧4"],
        "「超共感」伤害倍率": ["超共感"],
        "「超共感」伤害倍率（心灵）": ["超共感（心灵）"],
        "「显现惧形」一段伤害倍率": ["显现惧形一段", "显现惧形一段_1"],
        "「显现惧形」二段伤害倍率": ["显现惧形二段"],
        "「显现惧形」三段伤害倍率（心灵）": ["显现惧形三段（心灵）"],
        "「将军」伤害倍率": ["将军", "将军_1"],
        "「将军」伤害倍率（心灵）": ["将军（心灵）", "将军（心灵）_1"],
        "「将军」：每层凝实情感额外伤害倍率（心灵）": ["「将军」：每层凝实情感额外伤害倍率（心灵）"],
        "「心灵的破绽」：凝实情感额外伤害倍率": ["心灵的破绽"],
    },
    "NitsaUltraSkill": {
        "「极轨终结：心渊的囚兽」伤害倍率": ["极轨终结", "极轨终结_1"],
        "「焕然的决心」每层额外伤害倍率（心灵）": ["「焕然的决心」每层额外伤害倍率（心灵）"],
        "「重塑的自我」每层额外伤害倍率": ["「重塑的自我」每层额外伤害倍率"],
    },
    "NitsaQTE": {"伤害倍率": ["援护技"]},
}
# These three Everness fields contain unscaled coefficients despite their %
# templates. Confirm the complete overlap before converting the full series.
RAW_RATIOS = {
    "「将军」：每层凝实情感额外伤害倍率（心灵）",
    "「焕然的决心」每层额外伤害倍率（心灵）",
    "「重塑的自我」每层额外伤害倍率",
}


def _table(html: str, key: str) -> tuple[dict, dict]:
    widgets = re.findall(r"var\s+widgetId\s*=\s*['\"]" + key + r"['\"];(.*?)</script>", html, re.S)
    if len(widgets) != 1:
        raise ValueError(f"{key}: missing or ambiguous table")

    def literal(field: str):
        match = re.search(r"var\s+" + field + r"\s*=\s*(.*?);", widgets[0], re.S)
        if not match:
            raise ValueError(f"{key}: missing {field}")
        # Read literals only. No page scripts are executed.
        return ast.literal_eval(re.sub(r"//[^\n]*", "", match[1]))

    labels = literal("HEADERS")
    levels = literal("LEVELS")
    rows = literal("ROWS")
    if (levels != list(range(1, 11 if key.endswith("QTE") else 12)) or
            len(rows) != len(levels) or len(labels) != len(set(labels)) or
            any(len(row) != len(labels) for row in rows)):
        raise ValueError(f"{key}: unexpected table dimensions or levels")
    if literal("COLUMN_FORMAT") or not re.search(r"var\s+pct\s*=\s*v\s*\*\s*100", widgets[0]):
        raise ValueError(f"{key}: verify table units")
    return dict(zip(labels, zip(*rows))), literal("MULTI_HIT")


def _percent(values):
    return [float(Decimal(str(v)) * 100) for v in values]


def _combine(label: str, raw: tuple, original: list) -> list:
    precise = _percent(raw)
    overlap = original[:len(raw)]
    if len(overlap) != len(raw) or any(value <= 0 for value in precise):
        raise ValueError(f"{label}: invalid damage series")
    if label in RAW_RATIOS and overlap == list(raw):
        return _percent(original)
    # Everness truncates most percentages to integers. Reject unrelated data.
    if any(abs(x - y) > 1 for x, y in zip(overlap, precise)):
        raise ValueError(f"{label}: damage series disagree")
    return precise + original[len(raw):]


def apply_precision(esper: dict, html: str | None = None) -> str:
    """Update one raw esper in place after verification and return its source URL."""
    role_id = str(esper["id"])
    if role_id not in URLS:
        return ""
    url = URLS[role_id]
    if html is None:
        with urlopen(Request(url, headers={"User-Agent": "KekeZhushouLocalImporter/1.0"}), timeout=45) as r:
            html = r.read().decode("utf-8")
    updates = []
    extra = None
    for suffix in ("Melee", "Skill", "UltraSkill", "QTE"):
        key = NAMES[role_id] + suffix
        skill, = esper[suffix.lower()]
        if skill["id"] != f"GA_{NAMES[role_id]}_{suffix}":
            raise ValueError(f"{key}: skill ID mismatch")
        columns, hits = _table(html, key)
        by_name = {stat["name"]: stat for stat in skill["stats"]}
        if len(by_name) != len(skill["stats"]):
            raise ValueError(f"{key}: ambiguous stat names")
        for name, labels in COLUMNS[key].items():
            stat = by_name[name]
            pattern = re.findall(r"\{(\d+)\}%(?:\*(\d+))?", stat["value_name"])
            parts = [(int(index), int(count or 1)) for index, count in pattern]
            if parts != [(i, hits.get(label, 1)) for i, label in enumerate(labels)]:
                raise ValueError(f"{key}: verify hit counts and percentages for {name}")
            values = [_combine(label, columns[label], original)
                      for label, original in zip(labels, stat["values"], strict=True)]
            updates.append((stat, values))
        if key == "ExeMelee":
            awakening = esper["stars"]["awaken"][4]
            values = _combine(AWAKENING_5, columns[AWAKENING_5], awakening["values"][0])
            if ("数字残像" not in awakening["desc"] or hits.get(AWAKENING_5, 1) != 1):
                raise ValueError("Exe: check awakening 5")
            updates.append((awakening, [values]))
            if AWAKENING_5 not in by_name:
                extra = {"name": AWAKENING_5, "icon": "", "value_name": "{0}%", "values": [values]}
            elif by_name[AWAKENING_5]["values"] != [values]:
                raise ValueError("Exe: conflicting awakening 5 data")
    for stat, values in updates:
        stat["values"] = values
    if extra:
        esper["melee"][0]["stats"].append(extra)
    return url
