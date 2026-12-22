// Check the shipped scorer against every four-stat combination in the guide.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(root, 'cassette_scoring.js'), 'utf8'), {window});
const scoring = window.KekeCassetteScoring;
const profiles = require('../data/knowledge/character_overrides.json').characters;
const tapes = require('../data/knowledge/encyclopedia/sky_curtains.json').items;
const drives = require('../data/knowledge/encyclopedia/driver_blocks.json').items;
const names = scoring.AFFIX_OPTIONS.sub;

function* combinations(start = 0, current = []) {
  if (current.length === 4) { yield current; return; }
  for (let i = start; i < names.length; i++) yield* combinations(i+1, [...current, names[i]]);
}

let roles = 0, cases = 0, increases = 0, unchanged = 0;
for (const [role, profile] of Object.entries(profiles)) {
  const guide = profile.recommended?.cassette;
  if (!guide?.recommended_sub_affixes?.length) continue;
  const tape = tapes.find(item => item.id === guide.id);
  assert.ok(tape, role);
  const ranks = new Map(guide.recommended_sub_affixes.map(row => [scoring.canonicalAffix(row), row.priority]));
  const best = [...ranks.values()].sort((a,b) => b-a);
  const additions = names.filter(name => !ranks.has(name)).map(name => ({
    name, cassette: {...guide, recommended_sub_affixes:[...guide.recommended_sub_affixes, {name, priority:1}]}
  }));
  roles++;
  for (const combination of combinations()) {
    const gear = {rarity:'gold', sub_stats:combination.map(name => ({name}))};
    const drive = drives[cases++ % drives.length];
    const label = role + ' ' + combination.join('/');
    const hits = combination.map(name => ranks.get(name)).filter(Boolean);
    const k = hits.length;
    const sum = values => values.reduce((a,b) => a+b, 0);
    const expected = 25 + (k ? 18.75 * k * sum(hits) / sum(best.slice(0,k)) : 0);
    const original = scoring.scoreDrive(gear, guide, drive).score;
    const originalTape = scoring.scoreItem(gear, guide, tape).subPoints;
    assert.ok(Math.abs(original - expected) < 1e-9, label);
    assert.ok(Math.abs(originalTape - expected * 0.4) < 1e-9, label);
    for (const {name, cassette} of additions) {
      const updated = scoring.scoreDrive(gear, cassette, drive).score;
      const updatedTape = scoring.scoreItem(gear, cassette, tape).subPoints;
      assert.ok(Math.abs(updatedTape - updated * 0.4) < 1e-9, label);
      if (combination.includes(name)) {
        assert.ok(updated > original && updatedTape > originalTape, label + ' + ' + name);
        increases++;
      } else {
        assert.equal(updated, original, label + ' + ' + name);
        assert.equal(updatedTape, originalTape, label + ' + ' + name);
        unchanged++;
      }
    }
  }
}
assert.ok(roles && increases && unchanged);
console.log(`${roles} profiles, ${cases} rolls, ${increases+unchanged} P1 additions. Both tapes and drives increased on ${increases} hits and stayed unchanged on ${unchanged} misses.`);
