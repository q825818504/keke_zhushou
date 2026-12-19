#!/usr/bin/env python3
"""Import selected Everness characters without replacing the maintained overrides.

Python 3.10+. Run import_everness_arcs.py first. --check compares with live
data without touching the catalog. --offline uses a previous download cache.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen
from everness_skill_precision import URLS, apply_precision

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/knowledge"
CACHE = ROOT / "artifacts/everness"
API = "https://api.everness.info/data/"
SITE = "https://everness.info/zh-Hans/espers/"
# Source id, stable local id, display name, signature arc, optional set and build reference.
ROLES = {
    "1074": ("exe", "Exe", "xuxian-bifang", "diyabolosi", "https://gachage.win/zh/nte/characters/exe/"),
    "1078": ("nixia", "妮夏", "fork-nitsa", "emozhixie-zuzhou", "https://www.taptap.cn/moment/882633224864400945"),
    "1044": ("huili", "绘莉", "huaxia-juchang", None, None),
}
SUMMARIES = {
    "exe": "禁制机动队六队队长。攻击命中后积累「帧数」，消耗帧数导出「数字残像」协同攻击。维持高评分可以加快帧数积累。",
    "nixia": "禁制机动队六队见习队员。通过变轨技能积累「凝实情感」，消耗后强化自身输出。队伍触发「黯星」时，还能追加心灵伤害。",
    "huili": "噗卡乐园首席人偶师。通过「换幕」提升全队召唤物伤害，积累「喝彩」强化极轨终结的治疗和伤害传递效果。部分资料仍待实装核对。",
}
CATEGORIES = ("Melee", "Skill", "UltraSkill", "QTE", "Passive", "Peculiarity", "City")


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def encoded(data):
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode()


def download(url, file, offline):
    if offline:
        return file.read_bytes()
    request = Request(url, headers={"User-Agent": "KekeZhushouLocalImporter/1.0"})
    with urlopen(request, timeout=40) as response:
        data = response.read()
    if file.suffix == ".webp":
        if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
            raise ValueError(f"Not a WebP: {url}")
    elif file.suffix == ".json":
        json.loads(data)
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_bytes(data)
    return data


def clean(text):
    return re.sub(r"<[^>]+>", "", text or "").replace("\r\n", "\n").strip()


def levels(rows):
    return [{"level": int(row["level"]), "items": [
        {"id": key, "amount": count}
        for key, count in zip(row["items_id"], row["amount"], strict=True)
    ]} for row in rows]


def values(row):
    """Retain repeats, units, multiple hits and per-level coefficients."""
    columns = row.get("values") or []
    if not columns:
        return []
    return [row["value_name"].format(*(str(n).removesuffix(".0") for n in v)).strip()
            for v in zip(*columns, strict=True)]


def growth(role):
    """Everness lists level growth alone. Add the cumulative ascension bonus.

    Verified at each level against 24 existing characters and Exe / Elyms.
    The bonus rounds separately, half-up, before adding it to the base value.
    """
    milestones = [int(entry["level"]) for entry in role["breakthrough"]]
    if milestones != [20, 30, 40, 50, 60, 70]:
        raise ValueError("Unexpected ascension levels")
    boosts = {"HPMaxBase": 8, "DefBase": 8, "AtkBase": 5}
    result = []
    for stat in role["stats"]:
        raw = stat["values"]
        rate = boosts.get(stat["id_stats"], 0)
        if rate and raw[20] - raw[19] > raw[0] / 3:
            raise ValueError("Review source: ascension may already be included")
        curve = [v + (raw[0] * rate * sum(lvl > m for m in milestones) + 5) // 10
                 for lvl, v in enumerate(raw, 1)]
        result.append({**stat, "values": curve})
    return {"level_cap": 80, "stats": result, "includes_ascension": True}


def glossary(row):
    return [{"name": clean(entry["name"]), "text": clean(entry["desc"])}
            for entry in row.get("additional_desc", []) if entry.get("desc")]


def skills_for(role, gaps):
    skills, costs = [], []
    for category in CATEGORIES:
        for index, row in enumerate(role[category.lower()], 1):
            name = row["name"]
            entries = row.get("level_data", {})
            if "<!>" in name:
                name = f"都市特技 {index}（待补充）"
                parts = [{"name": "", "text": "资料站暂未提供名称和效果，养成页可查看已公布的材料。"}]
                gaps.append(name)
            elif entries:
                parts = [{"name": "", "text": clean(v["desc"])} for v in entries["desc"]]
            elif isinstance(row["desc"], list):
                parts = [{"name": clean(title), "text": clean(desc)}
                         for title, desc in zip(row["desc_name"], row["desc"], strict=True)]
            else:
                parts = [{"name": clean(row.get("desc_name")), "text": clean(row["desc"])}]
            parts.extend(glossary(row))
            params = []
            for stat in row.get("stats", []):
                curve = values(stat)
                if not curve or any(0 in column for column in stat["values"]):
                    # Pre-release skills can have no values or rounded-to-zero HP scaling.
                    gaps.append(name + " · " + stat["name"])
                    curve = ["待核实"] * 13 if not curve else [
                        "待核实" if any(column[i] == 0 for column in stat["values"]) else v
                        for i, v in enumerate(curve)]
                params.append({"label": stat["name"], "source_key": stat["name"],
                               "values": curve, "current_value": curve[0]})
            cost = levels(entries.get("materials") or row.get("materials", []))
            if cost:
                costs.append({"name": name, "levels": cost})
            cap = max([len(p["values"]) for p in params] + [s["level"] for s in cost] + [1])
            skills.append({"id": row["id"], "name": name, "category": category,
                           "description_parts": parts,
                           "raw_text": "\n".join([name, category] + [f"{p['name']} {p['text']}".strip() for p in parts]),
                           "level_cap": cap, "parameters": params})
    return skills, costs


def terminal_of(role):
    board = role["equip_slots"]
    stat, = board["stats"]
    # Like the existing Mysqil entries, use cells 1..5 inside a 7×7 matrix.
    cells = [{"row": i, "column": j} for i, row in enumerate(board["slots"])
             for j, value in enumerate(row) if value == 0]
    if len(cells) != 20 or not all(1 <= v <= 5 for cell in cells for v in cell.values()):
        raise ValueError(f"Unexpected terminal for {role['name']}")
    return {"id": "terminal", "name": board["type_name"],
            "description": board["desc"].format(stat["name"], stat["value"]),
            "effects": [f"{stat['name']} +{stat['value']}" + ("%" if stat["bShowPercent"] else "")],
            "source_type": "everness_api",
            "layout": {"rows": 7, "columns": 7, "active_slots": cells, "source_type": "everness_api"}}


def loadout(arc, cassette, terminal, guide):
    result = {"weapon": {"id": arc["id"], "name": arc["name"], "rating": arc["rarity"],
                         "asset": arc["image"]["local_path"], "source_url": arc["source"]["url"]},
              "cassette": None}
    if cassette:
        result["cassette"] = {
            "id": cassette["id"], "name": cassette["name"], "category": cassette["category"],
            "cassette_type": "空幕卡带", "element": cassette["element"].removesuffix("属性"),
            "icon": cassette["images"]["gold"]["local_path"],
            "source_url": cassette["source"]["url"], "recommendation_source": guide,
            "acquisition": cassette["acquisition"],
            "set_effects": [{"pieces": n, "description": cassette["set_effects"][key]}
                            for n, key in [(2, "two_piece"), (4, "four_piece")]],
            "main_affix_pool": cassette["main_affix_pool"]["items"],
            "sub_affix_pool": cassette["sub_affix_pool"]["items"],
            "recommended_main_affixes": [], "recommended_sub_affixes": [], "terminal": terminal}
    return result


def character(role, items, arcs, sets, output, offline, now):
    slug, name, arc_id, set_id, guide = ROLES[role["id"]]
    arc = arcs[arc_id]
    if role["name"] != name or role["rarity"] != 5 or role["tags"]["arcs_tags"]["name"] != arc["type"]:
        raise ValueError(f"Check identity, rarity or arc type for {name}")
    folder = Path("data/resources/characters") / slug
    assets, gaps = {}, []

    def asset(kind, icon, destination):
        if not re.fullmatch(r"/Game/UI/[\w/-]+", icon):
            raise ValueError(icon)
        url = API + "assets/" + icon.removeprefix("/Game/UI/") + ".webp"
        local = (folder / destination).as_posix()
        if local in assets:
            if assets[local]["source_url"] != url:
                raise ValueError(f"Conflicting asset paths: {local}")
            return local
        cache = CACHE / "img" / (hashlib.sha256(url.encode()).hexdigest() + ".webp")
        data = download(url, cache, offline)
        if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
            raise ValueError(f"Bad image for {local}")
        assets[local] = {"type": kind, "source_url": url, "local_path": local,
                         "sha256": hashlib.sha256(data).hexdigest()}
        output[ROOT / local] = data
        return local

    asset("character_icon", role["icon"], f"characters/{slug}-icon.webp")
    outfit = next(f for f in role["fashion"] if f["isDefault"])
    asset("character_portrait", outfit["portraitImg"], f"characters/{slug}.webp")

    def star(entry, resonance=False):
        desc = clean(entry["desc"])
        curve = values(entry)
        if curve:
            desc = desc.format(f"{entry['values'][0][0]}～{entry['values'][0][-1]}")
            desc += f"\nLv.1–{len(curve)} 倍率：" + " → ".join(curve)
        desc += "".join(f"\n{v['name']}：{v['text']}" for v in glossary(entry))
        result = {"name": entry["name"], "description": desc,
                  "asset": asset("awakening_icon", entry["icon"], f"awaken/{Path(entry['icon']).name}.webp")}
        if resonance:
            result["level"] = int(re.match(r"\d+", entry["type_name"])[0])
        return result

    awakenings = [star(z) for z in role["stars"]["awaken"]]
    resonance = [star(z, True) for z in role["stars"]["resonance"]]
    skills, costs = skills_for(role, gaps)
    steps = levels(role["breakthrough"])
    catalog = {}
    for step in steps + [step for skill in costs for step in skill["levels"]]:
        for item in step["items"]:
            key = item["id"]
            if key not in catalog:
                material = items[key.casefold()]
                icon = material["icon"]
                catalog[key] = {"name": material["name"], "icon": icon}
                asset("material", icon, f"items/{Path(icon).name}.webp")

    voices = {lang: role["profile"]["voice" + prop].strip() for lang, prop in
              [("中文", "Chinese"), ("英文", "English"), ("日文", "Japanese"), ("韩文", "Korean")]}
    sources = [guide] if guide else []
    if role["id"] in URLS:
        sources.append(URLS[role["id"]])
    if slug == "exe":
        # The Everness profile for 1074 currently includes Iroi's introduction and voice cast.
        voices = {"中文": "杨超然", "英文": "John Patneaude", "日文": "松岡禎丞", "韩文": "김민주"}
        sources.append("https://nte.nanoka.cc/character/1074")
    terminal = terminal_of(role)
    tags = [tag["name"] for tag in role["tags"]["char_tags"]]
    review = [{"field": "source_review", "value": "社区资料，待游戏内复核",
               "source_type": "community_source", "status": "pending"}]
    if gaps:
        review.append({"field": "skills", "value": "待核实：" + "、".join(gaps),
                       "source_type": "import_validation", "status": "pending"})
    source_url = SITE + role["id"]
    record = {
        "schema_version": "0.3", "entity_type": "character", "id": slug, "name": name,
        "review_status": "draft",
        "basic": {"rarity": "S", "element": role["element"][0]["name"], "cassette_type": arc["type"],
                  "role": "主C" if "主力输出" in tags else "生存 / 治疗 / 增益",
                  "position": "待补充", "rating": "待确认", "summary": SUMMARIES[slug]},
        "recommended": loadout(arc, sets.get(set_id), terminal, guide),
        "terminal": terminal, "drive_layout_image": "",
        "base_stats": growth(role),
        "skills": skills, "awakenings": awakenings, "resonance": resonance, "voice_actors": voices,
        "cultivation": {"ascension": steps, "skills": costs, "material_catalog": catalog},
        "assets": list(assets.values()),
        "provenance": {"source": "everness_info", "source_name": "Everness · 异环资料站",
                       "source_url": source_url, "imported_at": now, "source_license": "未声明",
                       "supplemental_sources": sources},
        "scope": {"included": ["基础资料", "基础属性成长", "技能描述与倍率", "觉醒", "共鸣",
                               "突破材料", "技能升级材料", "终端", "弧盘"],
                  "excluded": ["配队推荐", "实测评分"],
                  "note": "等级属性含各级突破加成。缺失的技能参数标记为待核实。推荐套装仅供参考，手工维护的配置优先。"},
        "manual_review": review,
    }
    if len(steps) != 6 or len(awakenings) != 6 or len(resonance) != 2 or len(skills) != 9:
        raise ValueError(f"Incomplete character data: {name}")
    if len(role["stats"]) != 5 or any(len(s["values"]) != 80 for s in role["stats"]):
        raise ValueError(f"Incomplete stats: {name}")
    if re.search(r"<!>|\{\d+\}", json.dumps(record, ensure_ascii=False)):
        raise ValueError(f"Unresolved placeholders: {name}")
    file = DATA / "characters" / f"{slug}.json"
    if file.exists():
        old = read(file)
        if old.get("id") != slug or old.get("name") != name:
            raise ValueError(f"Local id conflict: {slug}")
        record["provenance"]["imported_at"] = old["provenance"]["imported_at"]
        if record != old:
            record["provenance"]["imported_at"] = now
    output[file] = encoded(record)
    output[ROOT / folder / "manifest.json"] = encoded({
        "resource_root": folder.as_posix(), "entity_type": "character", "entity_id": slug,
        "asset_count": len(assets), "source_snapshot": source_url, "source_license": "未声明",
        "updated_at": record["provenance"]["imported_at"][:10]})
    print(f"{name}: {len(assets)} assets, {len(catalog)} materials, {len(gaps)} pending checks")
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    def table(name):
        return json.loads(download(API + f"main/zh-Hans/{name}.json", CACHE / f"{name}.json", args.offline))

    roles = {row["id"]: row for row in table("espers")}
    items = {item["id"].casefold(): item for item in table("items")}
    arcs = {a["id"]: a for a in read(DATA / "encyclopedia/arc_drives.json")["items"]}
    sets = {s["id"]: s for s in read(DATA / "encyclopedia/sky_curtains.json")["items"]}
    files = {}
    records = {f.stem: read(f) for f in (DATA / "characters").glob("*.json") if f.stem != "zhenhong"}
    for key, url in URLS.items():
        source = download(url, CACHE / f"ntestation-{key}.html", args.offline)
        apply_precision(roles[key], source.decode("utf-8"))
    for key, (slug, *_) in ROLES.items():
        records[slug] = character(roles[key], items, arcs, sets, files, args.offline, now)
    missing = {row["name"].strip("「」") for row in roles.values()} - {"真红"} - {r["name"] for r in records.values()}
    if missing:
        raise ValueError(f"New names need a reviewed ID mapping: {sorted(missing)}")
    bundle = json.dumps(dict(sorted(records.items())), ensure_ascii=False, separators=(",", ":"))
    files[DATA / "characters/other_characters.js"] = (
        "window.characterKnowledge = Object.assign(window.characterKnowledge || {}, " + bundle + ");\n").encode()
    changed = []
    for path, content in files.items():
        previous = path.read_bytes() if path.exists() else b""
        if path.suffix != ".webp":
            previous = previous.replace(b"\r\n", b"\n")
        if previous != content:
            changed.append(path.relative_to(ROOT))
            if not args.check:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(content)
    if args.check and changed:
        raise SystemExit("Out of date: " + ", ".join(map(str, changed)))
    print(f"Verified {len(records) + 1} characters; changed files: {len(changed)}")


if __name__ == "__main__":
    main()
