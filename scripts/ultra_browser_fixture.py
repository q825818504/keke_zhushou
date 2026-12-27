"""Local UI fixture with two competing builds, backed only by the in-memory game stand-in."""
from pathlib import Path
import json
import os

from native_equipment_fixture import World
from inventory.equipment_layout import CATALOG
from runtime import public_server


def stat(name, value):
    return {'names': {'zh_cn': name}, 'value': value, 'percent': 0 < value < 1}


world = World()
world.characters = [{'character_id': cid, 'uid': {'slot': 100 + i, 'serial': 1}}
                    for i, cid in enumerate([1046, 1052, 1054, 1055, 1057, 1070, 1071, 1072, 1076])]
world.rows = []
for build, main, subs in [
    ('A', stat('暴击率', .25), [stat('生命值', 180), stat('防御力', 12), stat('暴击伤害', .05), stat('通用伤害增强', .02)]),
    ('B', stat('环合强度', 72), [stat('攻击力', 18), stat('防御力', 12), stat('暴击伤害', .05), stat('通用伤害增强', .02)])
]:
    for geometry in (None, 'Hen2', 'ZhiJiao1', 'ZhiJiao3', 'Shu4'):
        index = len(world.rows) + 1
        equipped = index <= 2
        world.rows.append({
            'uid': {'slot': 200 + index, 'serial': 1}, 'item_id': str(index),
            'kind': 'module' if geometry else 'core', 'level': 20, 'quality': 'orange',
            'names': {'zh_cn': '驱动块 ' + build if geometry else '【失落光芒】'},
            'main_stats': [stat('攻击力', 64) if geometry else main], 'sub_stats': subs,
            'equipped': equipped, 'equipped_character_id': 1046 if equipped else None,
            'equipped_character_uid': world.characters[0]['uid'] if equipped else None,
            'equipped_placement': {'row': 1, 'column': 1} if equipped and geometry else None,
            'geometry': geometry, 'grid': len(CATALOG['shapes'][geometry]) if geometry else None,
            'locked': False, 'discarded': False
        })

root = Path(__file__).resolve().parents[1]
inventory = world.service(Path(os.environ['KEKE_ULTRA_TEST_DIR']), 'Ultra 测试')
server = public_server(Path(os.environ.get('KEKE_TEST_PUBLIC_ROOT', root / 'build/desktop/public')), 0, inventory=inventory)
print(json.dumps({'port': server.server_port}), flush=True)
try:
    server.serve_forever()
finally:
    server.server_close()
    inventory.close()
