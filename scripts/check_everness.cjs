// Offline data regression. Compare user-facing bundles with the desktop JSON sources.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");

const root = path.resolve(__dirname, "..");
const bytes = file => fs.readFileSync(path.join(root, file));
const read = file => JSON.parse(bytes(file).toString("utf8"));
const sha = data => createHash("sha256").update(data).digest("hex");
const window = {};
for (const file of ["characters/zhenhong", "characters/other_characters", "character_overrides", "encyclopedia/arc_drives"]) {
  vm.runInNewContext(bytes("data/knowledge/" + file + ".js").toString("utf8"), { window });
}
const roles = JSON.parse(JSON.stringify(window.characterKnowledge));
const overrides = read("data/knowledge/character_overrides.json");
const catalog = read("data/knowledge/encyclopedia/arc_drives.json");
assert.deepEqual(JSON.parse(JSON.stringify(window.characterOverrides)), overrides);
assert.deepEqual(JSON.parse(JSON.stringify(window.arcDriveKnowledge)), catalog);
const files = fs.readdirSync(path.join(root, "data/knowledge/characters")).filter(f => f.endsWith(".json"));
assert.equal(files.length, Object.keys(roles).length);
for (const file of files) {
  assert.deepEqual(roles[path.basename(file, ".json")], read("data/knowledge/characters/" + file), file);
}
const ocr = "desktop/vision/resources/";
const manifest = read(ocr + "resource-manifest.json").files.find(f => f.path === "catalog.json");
assert.equal(bytes(ocr + manifest.path).length, manifest.size);
assert.equal(sha(bytes(ocr + manifest.path)), manifest.sha256);
const names = read(ocr + "catalog.json").characters;
const boards = read("desktop/inventory/equipment-layouts.json").characters;
const arcs = new Map(catalog.items.map(item => [item.id, item]));
assert.equal(arcs.size, catalog.count);
assert.equal(new Set(catalog.items.map(item => item.name)).size, catalog.count);
for (const arc of arcs.values()) {
  assert.equal(sha(bytes(arc.image.local_path)), arc.image.sha256, arc.name);
  assert.equal(arc.passive.rank_descriptions.length, 5, arc.name);
  for (const text of arc.passive.rank_descriptions) assert.doesNotMatch(text, /\{\d+\}|待核实|待补充/, arc.name);
  for (const stat of arc.stats.rows) {
    assert.equal(stat.level_values.length, 80);
    assert.deepEqual(stat.values_at_breakpoints, arc.stats.level_breakpoints.map(n => stat.level_values[n - 1]));
  }
}

for (const [id, gid, weapon, panel] of [
  ["exe", 1074, "虚线彼方", [15271, 676, 884]],
  ["nixia", 1078, "e8=Q#", [15756, 652, 897]],
  ["huili", 1044, "花匣剧场", [17332, 588, 909]],
  ["yiermu", 1090, "静候彩铃", [15392, 660, 909]],
]) {
  const role = roles[id], maintained = overrides.characters[id] || {};
  const arc = arcs.get((maintained.recommended || role.recommended).weapon.id);
  assert.equal(arc.name, weapon);
  assert.equal(arc.type, role.basic.cassette_type);
  assert.equal(names.find(r => r.character_id === gid)?.name_zh, role.name);
  const cells = role.terminal.layout.active_slots.map(({ row, column }) => [row, column]);
  const offset = cells.flat().some(v => v > 5) ? 1 : 0;
  assert.deepEqual(cells.map(cell => cell.map(v => v - offset)), boards[gid].cells);
  assert.equal(new Set(cells.map(String)).size, 20);
  assert.equal(role.base_stats.stats.length, 5);
  for (const row of role.base_stats.stats) assert.equal(row.values.length, 80);
  assert.deepEqual(role.base_stats.stats.slice(0, 3).map(s => s.values[79]), panel);
  assert.equal(role.skills.length, 9);
  assert.equal(role.awakenings.length, 6);
  assert.deepEqual(role.resonance.map(r => r.level), [3, 6]);
  assert.doesNotMatch(JSON.stringify([role, maintained.resonance]), /<!>|\{\d+\}/);
  for (const skill of role.skills) {
    for (const param of skill.parameters) assert.equal(param.values.length, skill.level_cap, param.label);
  }
  for (const type of ["character_icon", "character_portrait"]) {
    const asset = role.assets.find(a => a.type === type);
    assert.ok(asset && !asset.placeholder, role.name + " " + type);
  }
  for (const asset of role.assets) assert.equal(sha(bytes(asset.local_path)), asset.sha256, asset.local_path);
  const { ascension, skills, material_catalog } = role.cultivation;
  assert.deepEqual(ascension.map(a => a.level), [20, 30, 40, 50, 60, 70]);
  assert.equal(skills.length, 8);
  for (const step of [...ascension, ...skills.flatMap(s => s.levels)]) {
    for (const item of step.items) {
      assert.ok(Number.isInteger(item.amount) && item.amount > 0);
      const material = material_catalog[item.id];
      assert.match(material.name, /\p{Script=Han}/u);
      assert.ok(role.assets.some(a => a.local_path.endsWith("/items/" + path.basename(material.icon) + ".webp")));
    }
  }
}
assert.equal(roles.exe.skills[0].parameters[0].values[0], "40.6%");
assert.match(roles.exe.awakenings[4].description, /12\.9%/);
assert.ok(roles.nixia.skills[1].parameters.some(p => p.values[0] === "214.45%"));
assert.match(arcs.get("huaxia-juchang").passive.rank_descriptions[1], /0\.375%/);
assert.match(arcs.get("jinghou-cailing").passive.rank_descriptions[1], /18\.75%/);
console.log("Catalog verified:", files.length, "characters,", arcs.size, "arcs. Profiles, materials, curves, OCR, boards and assets passed.");
