// Joint selection has to consider the complete maintenance catalog, even if a
// strong first pair leaves no legal third team. Independently verify the search.
const assert = require("node:assert/strict");
const load = require("./team_model_fixture.cjs");
const {sandbox:s,vm} = load();
const run = src => vm.runInContext(src,s);
const data = run("characterData"), byId = run("userTeamNameById");
const names = Object.keys(data);
// Candidate index 31 uses the signed bit. Empty pools, exact multiples of 32
// and an inclusive/exclusive boundary at the end must all agree with a scan.
for (const length of [0,1,31,32,33,63,64,65,96,129]) {
  const candidates=Array.from({length},(_,i)=>({memberNames:["c"+i, "g"+i%7]}));
  const match=s.userTeamCompatible(candidates);
  for (let start=0;start<=length+1;start++) {
    const conflicts=["g4","c32","c63"];
    const mask=match({memberNames:conflicts},start);
    const expected=candidates.map((p,i)=>i>=start && !p.memberNames.some(n=>conflicts.includes(n)));
    assert.equal(Array.from(mask,s.userTeamBitCount).reduce((n,k)=>n+k,0),expected.filter(Boolean).length);
    assert.deepEqual(candidates.map((_,i)=>!!(mask[i>>>5] & (1<<(i&31)))),expected);
  }
}
const pool = owned => run("userTeamOwnedNames=new Set("+JSON.stringify(owned)+")");
const engine = s.userTeamMechanics();
const auto = new Set("真红 小吱 娜娜莉 薄荷 卡厄斯 明音凛 残虹 白藏 安魂曲 黑羽 海月 Exe 妮夏".split(" "));
const power = new Map(names.map((name,i)=>[data[name].id,1n<<BigInt(i)]));
const mask = ids => ids.reduce((value,id)=>value|power.get(id),0n);
const catalog = s.window.teamTemplateKnowledge.teams.filter(t=>t.editorial.active && !t.editorial.awakening_requirements?.length).map(t=>{
  const ids = t.member_character_ids;
  const lead = byId[t.source_core_character_id];
  const assignedOnly = !auto.has(lead)
    || (lead==="薄荷" && ids.some(i=>["nanali","canhong","baizang"].includes(i)))
    || (lead==="海月" && ids.some(i=>["anhunqu","nixia"].includes(i)));
  const m = engine.analyze(t);
  assert(m.valid,t.id);
  return {id:t.id, person:lead, assignedOnly, mask:mask(ids), tier:m.priority, score:m.quality, build:m.investment};
});
const metrics = plans => {
  const tiers = plans.map(p=>p.tier).sort((a,b)=>a-b);
  return [...tiers,Math.min(...plans.map(p=>p.score)),plans.reduce((v,p)=>v+p.score,0),plans.reduce((v,p)=>v+p.build,0)];
};
const better = (a,b) => {
  if (!b) return true;
  for (let i=0;i<a.length;i++) if (a[i]!==b[i]) return a[i]>b[i];
  return false;
};
// Use arbitrary-precision member sets and recursion, independently of the
// solver's compatibility table, quality comparator and representative selection.
function oracle(owned,locks,blocked) {
  const allowed = mask(owned.filter(name=>!blocked.has(name)).map(name=>data[name].id));
  const eligible = catalog.filter(p=>(p.mask & allowed)===p.mask);
  const pools = Array.from({length:3},(_,i)=>{
    const byRoster = new Map();
    for (const p of eligible) {
      if (locks[i] ? p.person!==locks[i] : p.assignedOnly) continue;
      const prev = byRoster.get(p.mask);
      if (!prev || better([p.tier,p.score,p.build],[prev.tier,prev.score,prev.build])) byRoster.set(p.mask,p);
    }
    return [...byRoster.values()];
  });
  let total=0, optimum;
  const stack=[];
  function visit(used,lower) {
    const pos = stack.length;
    if (pos===3) {
      const rank = metrics(stack);
      if (better(rank,optimum)) optimum=rank;
      total++;
      return;
    }
    for (const team of pools[pos]) {
      if (team.mask<=lower || (team.mask&used)!==0n) continue;
      stack.push(team);
      visit(team.mask|used,pos<locks.length?0n:team.mask);
      stack.pop();
    }
  }
  visit(0n,0n);
  return {total,optimum};
}
let checks=0;
function compare(owned,locks,blocked=new Set()) {
  pool(owned);
  const result=s.userTeamRecommendTriples(locks,3,blocked);
  const expected=oracle(owned,locks,blocked);
  assert.equal(result.total,expected.total,"exact distinct 4+4+4 partitions for "+locks);
  assert.equal(result.triples.length,Math.min(3,expected.total));
  assert.equal(result.reason===null,expected.total>0);
  const seen=new Set();
  for (const group of result.triples) {
    const plans=Array.from(group.plans);
    assert.equal(plans.length,3);
    assert.equal(group.first,plans[0]);assert.equal(group.second,plans[1]);assert.equal(group.third,plans[2]);
    const used=plans.flatMap(p=>Array.from(p.memberNames));
    assert.equal(new Set(used).size,12);
    assert(used.every(n=>owned.includes(n)&&!blocked.has(n)));
    const key=plans.map(p=>Array.from(p.memberNames).sort().join("/")).sort().join("|");
    assert(!seen.has(key),"same four-person partition appeared twice");
    seen.add(key);
    for (const [i,p] of plans.entries()) {
      if (locks[i]) assert.equal(p.coreName,locks[i]);
      else assert.equal(p.mechanics.leadMode,"auto");
      assert(p.sourceRecord.editorial.active);
    }
  }
  if (expected.total) {
    const top=Array.from(result.triples[0].plans,p=>catalog.find(t=>t.id===p.id));
    assert.deepEqual(metrics(top),expected.optimum,"find the strongest legal group, including a hard lock");
  }
  checks++;
  return result;
}
const full=compare(names,[]);
assert.equal(full.total,447799);
assert.equal(full.firstCount,379);
assert.equal(s.userTeamRecommendPairs().total,27874);
assert.equal(s.userTeamRecommendTriples([],0).total,full.total);
assert.equal(s.userTeamRecommendTriples([],0).triples.length,0);
assert.equal(s.userTeamRecommendTriples([],12).triples.length,3);
assert.equal(s.userTeamRecommendTriples([],1).triples[0].id,full.triples[0].id);
assert.equal(s.userTeamRecommendTriples(["残虹","残虹"]).reason,"locks");
assert.equal(s.userTeamRecommendTriples(["真红","妮夏","零","浔"]).reason,"locks");
const conflictLocks=["真红","娜娜莉","伊洛伊"];
assert.equal(compare(names,conflictLocks).reason,"conflict");
const suggestion=s.userTeamSuggestUnlock(3,conflictLocks);
assert.equal(suggestion.name,"伊洛伊");
assert.deepEqual(Array.from(suggestion.leads),["真红","娜娜莉","Exe"]);
assert.deepEqual(conflictLocks,["真红","娜娜莉","伊洛伊"]);
const twelve=Array.from(full.triples[0].plans).flatMap(p=>Array.from(p.memberNames));
assert(compare(twelve,[]).total>0);
assert.equal(compare(twelve.slice(1),[]).total,0);
assert.equal(s.userTeamSuggestUnlock(3,conflictLocks),null);
for (const locks of [
  ["达芙蒂尔"],["达芙蒂尔","真红"],["达芙蒂尔","真红","妮夏"],["妮夏","真红","达芙蒂尔"],
  ["零","伊洛伊","哈尼娅"],["残虹","安魂曲","黑羽"],["明音凛","卡厄斯","真红"],["真红","Exe","阿德勒"]
]) compare(names,locks);
compare(names,["达芙蒂尔"],new Set(["黑羽","真红","妮夏"]));
compare(names.filter(n=>!["卡厄斯","哈索尔","Exe"].includes(n)),["残虹"]);
compare(names.filter(n=>!["黑羽","早雾","伊洛伊","真红","残虹"].includes(n)),[]);
const exact="残虹 达芙蒂尔 黑羽 灵可 真红 曳尔沐 明音凛 伊洛伊 妮夏 安魂曲 哈尼娅 阿德勒".split(" ");
for (const lead of ["残虹","达芙蒂尔"]) {
  const x=compare(exact,[lead,"真红","妮夏"]);
  assert(x.total>0);
  assert(x.triples[0].first.memberNames.includes("达芙蒂尔"));
}

// Only the fourth choice leaves room for the third team. IDs 0 and 32 are
// distinct characters even when a JS bitwise operator would conflate them.
{
  const {sandbox:t,vm:ctx} = load();
  const mock = Array.from({length:44},(_,i)=>"p"+i);
  ctx.runInContext(`for (const name of ${JSON.stringify(mock)}) {
    characterData[name]={id:name,role:"主C",element:"光",rarity:"B",knowledge:{mechanism_facts:{}}};
    userTeamNameById[name]=name;
  }
  userTeamOwnedNames=new Set(${JSON.stringify(mock)});`,t);
  const records=[];
  t.window.teamGuideStore={all:()=>records};
  const add=(id,indices,order=1)=>{
    const ids=indices.map(i=>mock[i]);
    const team={id,source_core_character_id:ids[0],member_character_ids:ids,source_order:order,editorial:{active:true}};
    records.push(team);
    return team;
  };
  add("dead-1",[0,1,2,32],1);
  add("dead-2",[0,1,2,33],2);
  add("dead-3",[0,1,2,34],3);
  const usable=add("fourth",[0,1,2,3],4);
  add("second",[4,5,6,7]);
  const last=add("third",[32,33,34,35]);
  const locks=["p0","p4","p32"];
  assert.equal(t.userTeamBuildPlans("p0").length,3);
  assert(!t.userTeamBuildPlans("p0").some(p=>p.id==="fourth"));
  assert.equal(t.userTeamRecommendPairs(locks.slice(0,2)).pairs[0].first.id,"dead-1");
  for (const pins of [[],locks.slice(0,1),locks.slice(0,2),locks,locks.slice().reverse()]) {
    const r=t.userTeamRecommendTriples(pins);
    assert.equal(r.total,1);
    assert.deepEqual(Array.from(r.triples[0].plans,p=>p.id).sort(),["fourth","second","third"]);
    checks++;
  }
  usable.editorial.active=false;
  const conflict=t.userTeamRecommendTriples(locks);
  assert.equal(conflict.reason,"conflict");
  assert.equal(conflict.triples.length,0);
  assert.equal(conflict.conflictNames.length,1);
  usable.editorial.active=true;
  last.editorial.active=false;
  assert.equal(t.userTeamRecommendTriples(locks).reason,"third");
  last.editorial.active=true;
  ctx.runInContext("userTeamOwnedNames.delete('p35')",t);
  const missing=t.userTeamRecommendTriples(locks);
  assert.equal(missing.reason,"third");
  assert.deepEqual(Array.from(missing.missingNames),["p35"]);
  ctx.runInContext("userTeamOwnedNames.add('p35')",t);
  add("alternative",[33,32,35,34]);
  assert.equal(t.userTeamRecommendTriples().total,1,"no mirrors or alternate lead duplicates");
  assert.equal(t.userTeamRecommendTriples(["p0","p4","p33"]).triples[0].third.id,"alternative");
  assert.equal(t.userTeamRecommendPairs(locks.slice(0,2),3,new Set(["p32"])).total,3,"reserved character excluded");
  assert.equal(t.userTeamRecommendTriples(["p32","p0","p4"]).total,1);
  checks+=6;
}
console.log("Three-team checks passed:",checks,"scenarios including independent optimum and count,",full.total,
  "full-roster partitions, 0-3 manual choices, locking order, exact 12, late candidates, 44-player roster, disabled and missing roles.");
