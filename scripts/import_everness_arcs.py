#!/usr/bin/env python3
"""Merge Everness arc data into the existing Mysqil catalog (Python 3.10+).

Run after the original Mysqil importer or directly on the checked-in catalog.
Existing Mysqil entries retain their IDs, curated stats and icon attribution.
Use --check to compare with the live public catalog without writing files.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

from import_mysqil_weapons import LEVELS, LEVEL_INDEXES, ROOT, rank_effect

API = "https://api.everness.info/data/"
INDEX = "https://everness.info/zh-Hans/arcs"
CATALOG = ROOT / "data/knowledge/encyclopedia/arc_drives.json"
TYPES = {1: "固态", 2: "液态", 3: "等离子", 4: "气态", 5: "聚合"}
QUALITY = {"orange": "S", "purple": "A", "blue": "B"}
# Keep links from character recommendations and previous user data stable.
LOCAL_IDS = {
    "fork_elyms": "jinghou-cailing",
    "fork_exe": "xuxian-bifang",
    "fork_nitsa": "fork-nitsa",
    "fork_ellie": "huaxia-juchang",
}
# This entry changed mechanics since the original Mysqil snapshot.
PASSIVE_UPDATES = {"fork_prism": "yuededuizhidian"}
# Everness rounds these particular per-rank values to one decimal place.
# The second source lists the unrounded values in the corresponding effect.
PRECISION = {
    "fork_elyms": ("静候彩铃", r"攻击力提升（([0-9.%/]+)）", (0,)),
    "fork_ellie": ("花匣剧场", r"每1000点生命上限提供（([0-9.%/]+)）通用伤害提升和（([0-9./]+)）环合强度", (1, 2)),
}


def fetch(url: str) -> bytes:
    request = Request(url, headers={"User-Agent": "KekeZhushouLocalImporter/1.0"})
    with urlopen(request, timeout=45) as response:
        return response.read()


def refine_ranks(arc: dict, values: list[dict], source: dict) -> None:
    name, pattern, indices = PRECISION[arc["id"]]
    url = "https://www.ntestation.com/" + quote(name)
    page = fetch(url).decode("utf-8")
    matches = list(re.finditer(pattern, re.sub(r"<[^>]+>", "", page)))
    if name != arc["name"] or len(matches) != 1:
        raise ValueError(f"{name}: review secondary source for tuning values")
    for index, group in zip(indices, matches[0].groups(), strict=True):
        row, = [r for r in values if r["id_value"] == index]
        exact = group.split("/")
        for old, new in zip(row["values"], exact, strict=True):
            if (new.endswith("%") != old.endswith("%") or
                    abs(Decimal(new.rstrip("%")) - Decimal(old.rstrip("%"))) > Decimal("0.05")):
                raise ValueError(f"{name}: conflicting values for tuning parameter {index}")
        row["values"] = exact
    source["rank_precision"] = {
        "site": "异环信息站", "url": url, "license": "未声明", "parameter_ids": list(indices),
    }
    source["note"] += "部分调弧倍率按异环信息站提供的小数精度补全。"


def passive(arc: dict, source: dict) -> dict:
    effect = arc["effect"]
    template = effect["description"].replace("\r\n", "\n").strip()
    values = []
    for row in effect["values"] or []:
        ranks = [str(v) for v in row["values"]]
        if len(ranks) != 5 or all(v in ("0", "0%", "") for v in ranks):
            raise ValueError(f'{arc["name"]}: missing tuning data for {row["id_value"]}')
        values.append({"id_value": row["id_value"], "b_is_percent": row["bIsPercent"], "values": ranks})
    if arc["id"] in PRECISION:
        refine_ranks(arc, values, source)
    descriptions = [rank_effect(template, values, level) for level in range(1, 6)]
    if any(not desc or re.search(r"\{\d+\}", desc) for desc in descriptions):
        raise ValueError(f'{arc["name"]}: unresolved parameters in tuning effect')
    return {
        "title": effect["name"], "description_template": template,
        "rank_values": values, "rank_descriptions": descriptions,
    }


def stats(arc: dict) -> dict:
    attack, secondary = arc["stats"]
    if attack["id_stats"] != "AtkBase" or any(len(s["values"]) != 80 for s in (attack, secondary)):
        raise ValueError(f'{arc["name"]}: invalid level curves')
    rows = []
    for index, stat in enumerate((attack, secondary)):
        rows.append({
            "name": stat["name"], "current_value": "—",
            "kind": "secondary" if index else "base_attack",
            "is_percent": stat["bIsPercent"],
            "source_icon_url": API + "assets/" + stat["icon"].removeprefix("/Game/UI/") + ".webp",
            "level_values": stat["values"],
            "values_at_breakpoints": [stat["values"][i] for i in LEVEL_INDEXES],
        })
    return {
        "level_breakpoints": LEVELS, "level_value_indexes": LEVEL_INDEXES, "rows": rows,
        "source_level_arrays": {
            "attack": attack["values"], "secondary": secondary["values"],
            "secondary_is_percent": secondary["bIsPercent"],
        },
    }


def merge(catalog: dict, arcs: list[dict]) -> dict[Path, bytes]:
    items = catalog["items"]
    by_id = {item["id"]: item for item in items}
    by_source = {arc["id"]: arc for arc in arcs}
    if len(by_id) != len(items) or len(by_source) != len(arcs):
        raise ValueError("Duplicate arc ID in catalog or source")
    icons = {}
    for key, local_id in (PASSIVE_UPDATES | LOCAL_IDS).items():
        arc = by_source[key]
        item = by_id.get(local_id)
        if item and item["name"] != arc["name"]:
            raise ValueError(f"{local_id}: source and catalog names differ")
        source = {
            "site": "Everness · 异环资料站", "author": "", "license": "未声明",
            "review_status": "pending", "url": f"{INDEX}/{key}", "snapshot_path": "",
            "source_id": key,
        }
        if key in PASSIVE_UPDATES:
            if not item:
                raise ValueError(f"Missing original arc: {local_id}")
            item["passive"] = passive(arc, source)
            item["source"]["passive"] = source
            continue

        if item is None:
            item = {"id": local_id}
            items.append(item)
        icon = arc["icon"]
        if not re.fullmatch(r"/Game/UI/UI_Icon/Fork/[a-zA-Z0-9_]+", icon):
            raise ValueError(f"{local_id}: unexpected icon path")
        url = API + "assets/" + icon.removeprefix("/Game/UI/") + ".webp"
        content = fetch(url)
        if content[:4] != b"RIFF" or content[8:12] != b"WEBP" or int.from_bytes(content[4:8], "little") != len(content) - 8:
            raise ValueError(f"{local_id}: invalid WebP icon")
        path = f"data/resources/encyclopedia/weapons/{local_id}/{local_id}.webp"
        icons[ROOT / path] = content
        rarity = QUALITY[arc["quality"]]
        kind = TYPES[arc["type_id"]]
        source.update(asset_path=icon, note="等级成长、调弧效果和图标取自 Everness。")
        item.update({
            "name": arc["name"], "rarity": rarity, "type": kind,
            "description": arc["desc"], "overview": f'{arc["name"]}是{rarity}级{kind}类弧盘。',
            "stats": stats(arc), "passive": passive(arc, source),
            "image": {"source_url": url, "local_path": path, "sha256": hashlib.sha256(content).hexdigest()},
            "source": source,
        })
    names = {item["name"] for item in items}
    missing = {arc["name"] for arc in arcs} - names
    if missing or len(names) != len(items):
        raise ValueError(f"Review new or duplicate arcs before importing: {sorted(missing)}")
    catalog["count"] = len(items)
    return icons


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="check only, without writing files")
    args = parser.parse_args()
    old = CATALOG.read_text(encoding="utf-8")
    catalog = json.loads(old)
    files = merge(catalog, json.loads(fetch(API + "main/zh-Hans/arcs.json")))
    if catalog != json.loads(old):
        catalog["retrieved_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    compact = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"))
    files[CATALOG] = (json.dumps(catalog, ensure_ascii=False, indent=2) + "\n").encode()
    files[CATALOG.with_suffix(".js")] = (
        "window.arcDriveKnowledge = JSON.parse(" + json.dumps(compact, ensure_ascii=False) + ");\n"
    ).encode()
    changed = []
    for path, data in files.items():
        existing = path.read_bytes() if path.exists() else b""
        if path.suffix in (".json", ".js"):
            existing = existing.replace(b"\r\n", b"\n")
        if existing != data:
            changed.append(str(path.relative_to(ROOT)))
            if not args.check:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
    if args.check and changed:
        raise SystemExit(f"Arc catalog out of date: {changed}")
    print(f'{catalog["count"]} arcs, {len(changed)} files updated')


if __name__ == "__main__":
    main()
