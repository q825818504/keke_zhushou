const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "cassette_scoring.js"), "utf8");
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: "cassette_scoring.js" });
const scoring = sandbox.window.KekeCassetteScoring;

assert.equal(scoring.weightForPriority(0), 0.25, "unselected legal affixes receive one tier below P1");
assert.equal(scoring.weightForPriority(undefined), 0, "an unread attribute is not a legal unselected attribute");
assert.equal(scoring.weightForPriority(1), 0.4, "priority 1 remains positive");
assert.equal(scoring.weightForPriority(2), 0.55);
assert.equal(scoring.weightForPriority(3), 0.7);
assert.equal(scoring.weightForPriority(4), 0.85);
assert.equal(scoring.weightForPriority(5), 1);
assert.equal(scoring.canonicalAffix({ name: "攻击力", is_percent: true }), "攻击力百分比");
assert.equal(scoring.canonicalAffix({ name: "攻击力", is_percent: false }), "攻击力");
assert.equal(scoring.canonicalAffix("全伤害加成"), "通用伤害增强", "catalog and role-editor names for the generic damage stat must match");

const cassette = {
  recommended_main_affixes: [
    { name: "暴击伤害", priority: 5 },
    { name: "暴击率", priority: 4 }
  ],
  recommended_sub_affixes: [
    { name: "暴击率", priority: 5 },
    { name: "暴击伤害", priority: 4 },
    { name: "环合强度", priority: 3 },
    { name: "倾陷强度", priority: 2 },
    { name: "生命值百分比", priority: 1 },
    { name: "攻击力百分比", priority: 1 },
    { name: "防御力百分比", priority: 1 },
    { name: "攻击力", priority: 1 }
  ]
};
const catalogCassette = { sub_affix_pool: { items: [
  "暴击率", "暴击伤害", "环合强度", "倾陷强度", "生命值（% / 固定值）",
  "攻击力（% / 固定值）", "防御力（% / 固定值）"
] } };
const item = (label, main, subs) => ({
  category: "tape", label,
  main_stats: [{ name: main }],
  sub_stats: subs.map(name => ({ name, is_percent: /百分比/.test(name) }))
});
const lowSubs = ["生命值百分比", "攻击力百分比", "防御力百分比", "攻击力"];
const highSubs = ["暴击率", "暴击伤害", "环合强度", "倾陷强度"];
const main5WeakSubs = scoring.scoreItem(item("A", "暴击伤害", lowSubs), cassette, catalogCassette);
const main4StrongSubs = scoring.scoreItem(item("B", "暴击率", highSubs), cassette, catalogCassette);
assert.equal(main5WeakSubs.subBreakdown.bestSum, 14, "four hits compare against 5+4+3+2");
assert.equal(main5WeakSubs.subBreakdown.prioritySum, 4);
assert.ok(Math.abs(main5WeakSubs.score - (60 + 10 + 30 * 4/14)) < 1e-9, "P5 main plus four P1 subs should score about 78.6");
assert.equal(main4StrongSubs.score, 91, "P4 main plus P5/P4/P3/P2 subs should score 91");
assert.ok(main4StrongSubs.score > main5WeakSubs.score, "stronger sub affixes can overcome a one-tier main difference");
assert.equal(scoring.qualityMultiplier({rarity:"S"}),1,"gold/S remains the existing baseline");
assert.equal(scoring.qualityMultiplier({rarity:"Purple"}),0.8,"purple/A gear carries 80% of the corresponding gold stat value");
assert.equal(scoring.qualityMultiplier({rarity:"B"}),0.6,"blue/B gear carries 60% of the corresponding gold stat value");
const purpleTape=scoring.scoreItem({...item("P","暴击伤害",lowSubs),rarity:"Epic"},cassette,catalogCassette);
const blueTape=scoring.scoreItem({...item("B","暴击伤害",lowSubs),rarity:"Rare"},cassette,catalogCassette);
assert.ok(Math.abs(purpleTape.score-main5WeakSubs.score*0.8)<1e-9,"cartridge main and sub score both scale to the purple stat values");
assert.ok(Math.abs(blueTape.score-main5WeakSubs.score*0.6)<1e-9,"cartridge main and sub score both scale to the blue stat values");
assert.ok(Math.abs(purpleTape.mainPoints-48)<1e-9 && Math.abs(purpleTape.subPoints-main5WeakSubs.subPoints*0.8)<1e-9,"the 60:40 components expose quality-adjusted values");

const offListMain = item("C", "生命值百分比", highSubs);
const ranked = scoring.rank([item("drive", "暴击率", highSubs), offListMain, item("A", "暴击伤害", lowSubs)], cassette, catalogCassette);
assert.equal(ranked.candidates.length, 2, "when a recommended main exists, only those items belong to the primary ranking");
assert.equal(ranked.candidates[0].item.label, "drive", "primary candidates must be sorted by score");
assert.equal(ranked.fallback.length, 1, "other main stats remain available as a separate fallback list");
assert.equal(ranked.fallback[0].mainPoints, 15, "unselected main gets its floor but stays in the fallback group");
assert.equal(ranked.fallbackMode, false);

const noMainHit = scoring.rank([offListMain], cassette, catalogCassette);
assert.equal(noMainHit.fallbackMode, true, "all items become fallback candidates when no recommended main is owned");
assert.equal(noMainHit.candidates[0].mainPoints, 15);
assert.equal(noMainHit.candidates[0].subPoints, 40);
assert.equal(scoring.rank([{ category: "drive" }], cassette, catalogCassette).total, 0, "drive blocks must not be scored by the cassette 60:40 rule");

const publicBuilder = fs.readFileSync(path.join(__dirname, "..", "desktop", "prepare_public.py"), "utf8");
assert.match(publicBuilder, /cassette_scoring\.js/ , "the local user EXE build must copy the shared scorer");
const publicScriptOrder = publicBuilder.match(/modules = \[([\s\S]*?)\]/)?.[1] || "";
assert.match(publicScriptOrder, /"cassette_scoring\.js"[\s\S]+"role_build_view\.js"[\s\S]+"role_build\.js"[\s\S]+"role_build_standard\.js"/, "scoring and shared view must precede both role-build controllers");

const driveCatalog = require('../data/knowledge/encyclopedia/driver_blocks.json').items[0];
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
function checkSubs(preferences, names, expectedRatio, rarity = 'gold') {
  const gear = {...item('test', '暴击伤害', names), rarity};
  const tape = scoring.scoreItem(gear, preferences, catalogCassette);
  const drive = scoring.scoreDrive(gear, preferences, driveCatalog);
  near(tape.subPoints, 40 * expectedRatio);
  near(drive.score, 100 * expectedRatio);
  assert.equal(tape.subBreakdown.hitCount, drive.subBreakdown.hitCount);
  near(tape.subBreakdown.basePoints + tape.subBreakdown.bonusPoints, tape.subPoints);
  near(drive.subBreakdown.basePoints + drive.subBreakdown.bonusPoints, drive.score);
  return tape;
}
const makeProfile = levels => ({
  ...cassette, recommended_sub_affixes: levels.map((priority, i) => ({name:highSubs[i], priority}))
});
const one = makeProfile([5]);
// Each extra top hit unlocks 18.75 more points on a four-stat gold drive.
for (let count=1; count<=4; count++) {
  const profile = makeProfile(Array(count).fill(5));
  const result = checkSubs(profile, highSubs, (count + (4-count) * 0.25) / 4);
  assert.equal(result.subBreakdown.validCount, 4);
  assert.equal(result.subBreakdown.hitCount, count);
  assert.equal(result.subBreakdown.bestSum, count*5);
  assert.equal(result.subBreakdown.basePoints, 10);
  assert.equal(result.subBreakdown.bonusPoints, count*7.5);
  assert.equal(result.subPoints === 40, count === 4);
  checkSubs(profile, lowSubs, 0.25);
}
// P5/P4/P4/P3 plus an optional P1, the original regression case.
const mixed = makeProfile([5, 4, 4, 3]);
checkSubs(mixed, lowSubs, 0.25);
checkSubs(mixed, ['暴击率', ...lowSubs.slice(1)], 0.4375);
checkSubs(mixed, ['倾陷强度', ...lowSubs.slice(1)], 0.25 + 0.1875 * 3/5);
checkSubs(mixed, ['暴击伤害', '倾陷强度', ...lowSubs.slice(2)], 0.25 + 0.375 * 7/9);
checkSubs(mixed, ['生命值', '生命值', '', '无法识别'], 0.0625);
checkSubs(mixed, highSubs, 1);
const withFifth = priority => ({...mixed, recommended_sub_affixes:[
  ...mixed.recommended_sub_affixes, {name:'防御力', priority}
]});
const matched = ['暴击率', '暴击伤害', '环合强度', '防御力'];
const unmatched = ['暴击率', '暴击伤害', '环合强度', '生命值'];
checkSubs(mixed, matched, 0.8125);
checkSubs(mixed, unmatched, 0.8125);
checkSubs(withFifth(1), unmatched, 0.8125);
checkSubs(withFifth(1), matched, 0.90625);
checkSubs(withFifth(2), matched, 0.25 + 0.75*15/16);
checkSubs(makeProfile([5,5,5,4]), lowSubs, 0.25);
checkSubs(makeProfile([5,4,3,1]), lowSubs, 0.25);
const notFour = {...mixed, recommended_sub_affixes:[
  ...mixed.recommended_sub_affixes.slice(0,3), {name:'暴击率 %', priority:5}, {name:'非法副属性',priority:5}
]};
checkSubs(notFour, lowSubs, 0.25);
checkSubs(notFour, highSubs, 0.8125);
const manyMains = {...mixed, recommended_main_affixes:mixed.recommended_sub_affixes};
assert.equal(scoring.scoreItem(offListMain, manyMains, catalogCassette).mainPoints, 15, 'main stats always use P0');
checkSubs(one, highSubs, 0.4375 * 0.8, 'purple');
checkSubs(one, highSubs, 0.4375 * 0.6, 'blue');
checkSubs(makeProfile([1]), highSubs, 0.4375);
checkSubs(makeProfile([5, 4, 3]), highSubs, 0.8125);
checkSubs(makeProfile([5, 4, 3, 2]), [...highSubs].reverse(), 1);
checkSubs(one, ['暴击率'], 1/4);
checkSubs(one, ['暴击率','暴击率 %','未知属性',''], 1/4);
checkSubs(one, ['防御力','防御力百分比','防御力（%）','暴击率'], 1.5/4);
checkSubs(one, [...lowSubs, '暴击率'], 0.25);
const invalid = {...one, recommended_sub_affixes:[...one.recommended_sub_affixes,
  {name:'暴击率 %',priority:5},{name:'无效属性',priority:1},{name:'防御力',priority:0}]};
checkSubs(invalid, highSubs, 0.4375);
assert.equal(scoring.scoreItem(item('?', '未知属性', highSubs), one, catalogCassette).mainPoints, 0);
assert.equal(scoring.scoreItem({sub_stats:[{name:'暴击率'}]}, one, catalogCassette).mainPoints, 0);
assert.equal(scoring.scoreItem({...offListMain,rarity:'blue'}, one, catalogCassette).mainPoints, 9);
assert.equal(scoring.scoreDrive(item('?', '暴击伤害', highSubs), makeProfile([]), driveCatalog), null);
assert.equal(scoring.scoreItem(item('?', '暴击伤害', highSubs), makeProfile([]), catalogCassette).subPoints, 0);
assert.equal(scoring.scoreItem(item('?', '暴击伤害', highSubs), one).subPoints, 17.5, 'older tapes may lack a pool');
const full = scoring.scoreDrive({sub_stats:highSubs.map(name=>({name}))},cassette,driveCatalog);
assert.equal(full.score,100);
assert.equal(scoring.scoreDrive({rarity:"purple",sub_stats:highSubs.map(name=>({name}))},cassette,driveCatalog).score,80,"purple drive substats scale by their measured 80% value");
assert.equal(scoring.scoreDrive({rarity:"blue",sub_stats:highSubs.map(name=>({name}))},cassette,driveCatalog).score,60,"blue drive substats scale by their measured 60% value");
assert.equal(scoring.scoreDrive({sub_stats:[]},cassette,driveCatalog),null);
const repeated = scoring.scoreDrive({sub_stats:Array(4).fill({name:'暴击率'})},cassette,driveCatalog);
assert.equal(repeated.score,25,'only one base and one bonus count for four identical rolls');
assert.equal(repeated.subBreakdown.validCount,1);
assert.equal(repeated.subBreakdown.hitCount,1);
const board = [[1,1],[1,2],[1,3],[1,4]];
const placed = (cells,column,score=100)=>({item:{cells,placement:{row:1,column}},score});
const result = scoring.scoreLoadout(100,[placed([[0,0],[0,1]],1)],board);
assert.equal(result.driveScore,50,'empty slots must lower graduation');
assert.equal(result.total,150);
assert.equal(result.graduation,75);
assert.equal(result.grade,'A');
assert.equal(scoring.scoreLoadout(100,[placed([[0,0],[0,1]],1),placed([[0,0],[0,1]],3)],board).total,200);
assert.equal(scoring.scoreLoadout(100,[placed([[0,0],[0,1],[0,2],[0,3]],1)],board).total,200,'partitioning the same cells into small blocks gives no extra points');
assert.equal(scoring.scoreLoadout(100,[placed([[0,0],[0,1]],1),placed([[0,0],[0,1]],2)],board),null,'overlap invalidates overall score');
assert.equal(scoring.scoreLoadout(100,[placed([[0,0],[0,1]],4)],board),null,'off-board cells invalidate overall score');
for(const [value,grade] of [[95,'ACE'],[94.99,'S'],[85,'S'],[70,'A'],[50,'B'],[49.99,'C']])assert.equal(scoring.grade(value),grade);
assert.equal(scoring.grade(undefined),null);
console.log('Scoring checks passed: fixed base and hit bonuses, P1 regression, tape/drive parity, rarity, duplicate and empty slots, board totals and grades.');
