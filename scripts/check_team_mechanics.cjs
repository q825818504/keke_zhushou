// Regression checks for the maintained four-slot catalog and the shared combat rules.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const load = require("./team_model_fixture.cjs");
const {sandbox:s,vm,root} = load();
const run = code => vm.runInContext(code,s);
const data = run("characterData");
const id = name => data[name].id;
const names = run("userTeamNameById");
const all = s.window.teamTemplateKnowledge.teams;
const live = all.filter(t => t.editorial.active);
const clone = t => JSON.parse(JSON.stringify(t));
const model = s.userTeamMechanics();
const pick = (core, mates, reaction) => {
  const ids = [core,...mates].map(id);
  return {id:"test-"+ids.join("-"),source_core_character_id:ids[0],member_character_ids:ids,
    source_archetype:core+reaction+"队",source_order:1,editorial:{active:true}};
};
const evaluate = (core, mates, reaction) => model.analyze(pick(core,mates,reaction));
const notes = plan => [plan.rotation,plan.output,...plan.assists,...plan.cautions].join(" ");
const selectPool = members => run("userTeamOwnedNames=new Set("+JSON.stringify(members)+")");
const pool = Object.keys(data);
const first = core => s.userTeamRecommendPlans(core)[0];
const groups = ts => [...new Set(ts.map(t=>t.source_core_character_id))];
const selected = p => p.memberNames.join("/");
const active = new Set(live.map(t=>t.id));
const fullCopy = JSON.stringify(all);
const read = filename => JSON.parse(fs.readFileSync(path.join(root,"data/knowledge",filename),"utf8").replace(/^\uFEFF/,""));
const base = read("team_templates.json");
const overrides = read("team_overrides.json");
const merged = new Map(base.teams.map(t=>[t.id,t]));
for(const [key,t] of Object.entries(overrides.edits)){
  assert.equal(key,t.id);
  merged.set(key,t);
}
for(const key of overrides.removed) merged.delete(key);
assert.deepEqual(clone(all),[...merged.values()],"desktop JSON and browser bundles must agree");
assert.deepEqual(clone(s.window.teamGuideOverrides),overrides);
let healers = 0;
let checked = 0;
const seen = new Set();
for (const t of all) {
  const n = t.member_character_ids.map(i=>names[i]);
  const k = t.source_core_character_id+"|"+[...t.member_character_ids].sort().join("|");
  assert(!seen.has(k), "duplicate composition "+t.id);
  seen.add(k);
  assert(!t.member_character_ids.includes("tajiduo"));
  selectPool(n);
  const options = s.userTeamRecommendPlans(names[t.source_core_character_id]);
  if (!t.editorial.active) {
    assert(!options.some(p=>p.id===t.id), "disabled plan cannot reappear "+t.id);
    continue;
  }
  assert.equal(options[0]?.id,t.id,"exact four-member pool "+t.id);
  const m = options[0].mechanics;
  if(t.source_core_character_id==="nixia" && t.editorial.nixia_mode) {
    const expected=t.editorial.nixia_mode==="relay"? /破绽/:/将军/;
    assert.match(m.output,expected);
  }
  assert(m.valid && Number.isFinite(m.quality) && m.output && m.rotation && m.survival);
  assert(m.primary && m.profile.reactions.includes(m.primary),t.id);
  assert(t.member_character_ids.every(i=>m.roles[i]));
  assert(m.openerIds.includes(m.openerId),t.id+" must use a compatible opener");
  if(t.editorial.opener_id) assert.equal(m.openerId,t.editorial.opener_id,t.id);
  // Check the alternatives too. A stale opener must never silently fall back to a different actor.
  for (const actor of t.member_character_ids) {
    const varied=model.analyze({...t,editorial:{...t.editorial,opener_id:actor}});
    assert.equal(varied.valid,m.openerIds.includes(actor),t.id+" opener "+actor);
    if(varied.valid) assert.equal(varied.openerId,actor,t.id+" assigned opening gauge");
  }
  if (n.includes("伊洛伊") || n.includes("埃德嘉")) {
    assert(m.counts.sustain && /治疗/.test(m.survival),t.id+" has real healing");
    healers++;
  }
  assert(!/暂不启用|暂不推荐|输出技能循环待核验/.test(t.editorial.notes),t.id);
  checked++;
}
selectPool(pool);
assert(healers>0 && checked===live.length);
assert.equal(s.userTeamCanPin("塔吉多"),false);
assert(!s.userTeamAvailableNames().includes("塔吉多"));
assert(!evaluate("Exe",["早雾","伊洛伊","阿德勒"],"黯星").valid);
assert(!evaluate("真红",["零","伊洛伊","九原"],"盈蓄").valid);
assert(!evaluate("残虹",["安魂曲","早雾","伊洛伊"],"失谐").valid);
assert(!evaluate("明音凛",["零","哈索尔","卡厄斯"],"延滞").valid);
assert(!evaluate("真红",["埃德嘉","伊洛伊","哈索尔"],"盈蓄").valid);
assert(!evaluate("真红",["零","哈索尔","塔吉多"],"延滞").valid);
{
  const n=first("娜娜莉"),k=first("卡厄斯"),r=first("真红");
  assert(["零","九原","伊洛伊"].every(c=>n.memberNames.includes(c)));
  assert.match(notes(n.mechanics),/复制体不占/);
  assert(s.userTeamRecommendPlans("娜娜莉").every(p=>p.memberNames.includes("零")&&p.memberNames.filter(c=>["九原","伊洛伊","浔"].includes(c)).length===2));
  assert.equal(k.primaryReaction,"延滞");
  assert(s.userTeamRecommendPlans("卡厄斯").every(p=>["零","哈索尔"].every(n=>p.memberNames.includes(n))));
  assert.match(notes(k.mechanics),/解除/);
  assert(r.memberNames.includes("零") && r.primaryReaction==="盈蓄");
  assert.match(r.mechanics.rotation,/创生.*延滞.*命中同一延滞目标/);
  assert.match(notes(r.mechanics),/独行/);
  const delayed = evaluate("卡厄斯",["曳尔沐","黑羽","伊洛伊"],"浸染");
  assert(delayed.valid && /不预支延滞/.test(notes(delayed)));
  const renew = evaluate("明音凛",["零","哈索尔","伊洛伊"],"延滞");
  assert.match(notes(renew),/30 弦能.*绝对音准/);
  assert.equal(evaluate("残虹",["灵可","早雾","伊洛伊"],"覆纹").roles.lingke,"合击减抗");
  assert.match(notes(evaluate("安魂曲",["残虹","黑羽","早雾"],"失谐")),/已经倾陷/);
  assert.match(notes(evaluate("残虹",["安魂曲","黑羽","早雾"],"失谐")),/同种效果的多层/);
  assert.match(notes(evaluate("薄荷",["零","九原","伊洛伊"],"创生")),/扩大花的命中范围/);
}
{
  const star=pick("Exe",["黑羽","早雾","伊洛伊"],"黯星");
  const fast=model.analyze(star);
  const slow=evaluate("Exe",["哈尼娅","早雾","阿德勒"],"黯星");
  assert.match(fast.rotation,/黑羽.+葬羽冥.+Exe/);
  assert.equal(fast.roles.heiyu,"启动协攻");
  assert.match(fast.survival,/伊洛伊治疗/);
  assert.equal(fast.components.cost,0,"黑羽在此不占长驻场");
  assert(fast.quality>slow.quality && slow.components.setup<fast.components.setup);
  assert(fast.profile.reactions.length>1 && !fast.rotation.includes("失谐"));
  assert.match(fast.output,/残像/);
  // If a maintainer removes a skill parameter or enhancement, rebuilding the model
  // must not grant that effect solely because the character has a familiar ID.
  const reduced=clone(data["黑羽"].knowledge.skills);
  const original=data["黑羽"].knowledge.skills;
  reduced.forEach(skill=>{skill.parameters=[];});
  data["黑羽"].knowledge.skills=reduced;
  assert(s.userTeamMechanics().analyze(star).components.setup<fast.components.setup);
  data["黑羽"].knowledge.skills=original;
  const starCycle=s.window.esperCycleKnowledge.cycles.find(c=>c.name==="黯星");
  const enhancements=starCycle.enhancements;
  starCycle.enhancements=enhancements.filter(x=>x.character_id!=="exe");
  assert(!notes(s.userTeamMechanics().analyze(star)).includes("额外得分"));
  starCycle.enhancements=enhancements;
  run("userTeamInvestmentByCharacterId={exe:{resonance:2}}");
  assert.equal(s.userTeamMechanics().analyze(star).investment,0,"no invented per-level bonus");
  run("userTeamInvestmentByCharacterId={exe:{resonance:3,hasSignatureArc:true}}");
  const invested=s.userTeamMechanics().analyze(star);
  assert.match(notes(invested),/评分不下降/);assert(invested.investment>0);
  assert.equal(invested.quality,fast.quality,"reported investment only breaks ties");
  assert.deepEqual(clone(invested.investmentNotes),["Exe（共鸣 3）","Exe（专属弧盘）"]);
  assert.equal(s.userTeamMechanics(true).analyze(star).investment,0,"private ownership must not leak into shared editor preview");
  run("userTeamInvestmentByCharacterId={ling:{resonance:6},adeler:{resonance:6}}");
  const prepared=s.userTeamMechanics();
  assert(prepared.analyze(pick("真红",["零","哈索尔","伊洛伊"],"盈蓄")).investmentNotes.includes("零（共鸣 6）"));
  assert(!prepared.analyze(pick("Exe",["黑羽","哈尼娅","阿德勒"],"黯星")).investmentNotes.includes("阿德勒（共鸣 6）"));
  run("userTeamInvestmentByCharacterId={}");
}
{
  const nixia=pick("妮夏",["达芙蒂尔","黑羽","伊洛伊"],"黯星");
  const front=model.analyze(nixia);
  assert.match(notes(front),/双将/);
  assert.match(notes(front),/只取伤害较高的一次/);
  assert.match(front.output,/将军/);
  nixia.editorial.nixia_mode="relay";
  const back=model.analyze(nixia);
  assert.match(back.output,/破绽/);
  assert(!back.output.includes("将军"));
  nixia.editorial.notes="前台将军，强度 T0";
  nixia.editorial.tags=["前台将军"];
  assert.equal(model.analyze(nixia).output,back.output,"notes must not override explicit resource use");
  nixia.editorial.nixia_mode="bad";
  assert(!model.analyze(nixia).valid);
  const outOfSync=pick("妮夏",["达芙蒂尔","早雾","伊洛伊"],"黯星");
  outOfSync.editorial.reaction_id="cycle_8";
  assert(!model.analyze(outOfSync).valid,"contradictory reaction title and setting");
  const noDark=evaluate("妮夏",["黑羽","哈索尔","伊洛伊"],"浸染");
  assert.match(notes(noDark),/无暗位/);assert.match(notes(noDark),/心灵伤害另算/);
  assert(!noDark.assists.some(t=>t.includes("黯星")));
  const discord=evaluate("妮夏",["达芙蒂尔","早雾","阿德勒"],"失谐");
  assert.match(discord.rotation,/浊燃.*双将.*同一目标.*黯星.*重叠/);
  assert.match(notes(discord),/直接施加不等于用援护/);
  assert(!discord.assists.some(t=>t.includes("闪将")),"direct state does not trigger the assist passive");
  assert(front.assists.some(t=>t.includes("闪将")),"a real soul assist should benefit 妮夏");
  const relayTeam=pick("妮夏",["达芙蒂尔","黑羽","哈索尔"],"黯星");
  relayTeam.editorial.nixia_mode="relay";
  const reserved=model.analyze(relayTeam);
  assert.equal(reserved.openerId,"dafutier");
  assert.match(reserved.rotation,/达芙蒂尔.+切妮夏援护命中开黯星/);
  assert(!reserved.rotation.includes("葬羽冥"));
  assert.match(notes(reserved),/留层离场后.+葬羽冥.+哈索尔.+浸染/);
  assert.equal(reserved.components.setup,0,"reserved gauge cannot also start the first reaction");
  assert(!reserved.assists.some(t=>t.includes("黑羽可在主输出期间协攻")));
  relayTeam.editorial.opener_id="heiyu";
  const spent=model.analyze(relayTeam);
  assert.match(spent.rotation,/黑羽.+葬羽冥.+达芙蒂尔/);
  assert(!spent.assists.some(t=>t.includes("浸染")));
  assert.match(notes(spent),/重新积攒环合值/);
  relayTeam.editorial.opener_id="zaowu";
  assert(!model.analyze(relayTeam).valid);
  const withHaniya=pick("Exe",["黑羽","哈尼娅","阿德勒"],"黯星");
  const automatic=model.analyze(withHaniya);
  withHaniya.editorial.opener_id="haniya";
  const assigned=model.analyze(withHaniya);
  assert.match(assigned.rotation,/哈尼娅.+音箱.+Exe/);
  assert.match(notes(assigned),/黑羽开终结（15秒）.*哈尼娅放音箱（8秒）/);
  assert(!notes(assigned).includes("16秒"),"transformation duration cannot be substituted for buff time");
  const followUp=evaluate("残虹",["灵可","曳尔沐","伊洛伊"],"覆纹");
  assert.match(notes(followUp),/魇舞可吃到曳尔沐终结的追加攻击增伤/);
  assert.match(notes(followUp),/曳尔沐开终结（20秒）.*伊洛伊点按变轨（20秒）/);
  assert(!notes(evaluate("Exe",["曳尔沐","黑羽","早雾"],"黯星")).includes("可吃到曳尔沐"),"never assume a hit counts as a follow-up");
  assert(!assigned.assists.some(t=>t.includes("快速开黯星")));
  assert(assigned.components.setup<automatic.components.setup);
  assert(assigned.quality<automatic.quality);
  const relayExe=evaluate("Exe",["妮夏","哈尼娅","伊洛伊"],"黯星");
  assert.match(relayExe.rotation,/妮夏.+留层离场.+哈尼娅.+Exe/);
  assert.equal(model.analyze(live.find(t=>t.source_core_character_id==="nixia"&&t.source_order===5)).openerId,"haniya");
  const disabled=all.filter(t=>t.member_character_ids.includes("huili")&&!t.editorial.active);
  assert.equal(disabled.length,7);
  for(const t of disabled.filter(t=>t.source_core_character_id!=="exe")) assert.equal(model.analyze(t).openerId,"huili");
}
{
  const original=s.window.teamGuideStore;
  const best=pick("Exe",["黑羽","早雾","伊洛伊"],"黯星");best.source_order=99;
  const slow=pick("Exe",["哈尼娅","早雾","阿德勒"],"黯星");
  const invalid=pick("Exe",["阿德勒","早雾","伊洛伊"],"黯星");
  const dupe={...slow,id:"same-four",member_character_ids:[...slow.member_character_ids].reverse()};
  s.window.teamGuideStore={all:()=>[invalid,slow,dupe,best]};
  assert.equal(first("Exe").id,best.id,"skill fit must beat source order");
  assert.equal(s.userTeamRecommendPlans("Exe").length,2,"wrong reaction rejected, duplicate removed");
  assert.equal(first("").id,best.id);
  const vals=Object.values(data).map(c=>[c.rarity,c.rating]);
  Object.values(data).forEach((c,i)=>{c.rarity=i%2?"B":"S";c.rating=i%2?"T4":"T0";});
  assert.equal(first("").id,best.id);
  Object.values(data).forEach((c,i)=>{[c.rarity,c.rating]=vals[i];});
  s.window.teamGuideStore=original;
}
const full=s.userTeamRecommendPlans();
assert(new Set(full.map(p=>p.coreName)).size>1,"comparable leads should be offered");
const cores=groups(live);
const sets=new Map(cores.map(c=>[c,live.filter(t=>t.source_core_character_id===c)]));
let pairCount=0, feasible=0;
for(const [i,a] of cores.entries()) for(const b of cores.slice(i+1)){
  const count=sets.get(a).reduce((sum,x)=>sum+sets.get(b).filter(y=>!y.member_character_ids.some(id=>x.member_character_ids.includes(id))).length,0);
  for(const [left,right] of [[a,b],[b,a]]){
    const r=s.userTeamRecommendPairs([names[left],names[right]]);
    assert.equal(r.total,count,"complete disjoint enumeration for "+left+" + "+right);
    assert.equal(r.pairs.length,Math.min(count,3));
    for(const {first:x,second:y} of r.pairs){
      assert.equal(x.coreName,names[left]);assert.equal(y.coreName,names[right]);
      assert.equal(new Set([...x.memberNames,...y.memberNames]).size,8);
      assert(active.has(x.id)&&active.has(y.id));
    }
  }
  pairCount+=count;
  if(count)feasible++;
}
assert.equal(s.userTeamRecommendPairs([]).total,pairCount);
for(const locks of [["Exe","妮夏"],["娜娜莉","浔"],["明音凛","卡厄斯"]]){
  const p=s.userTeamRecommendPairs(locks).pairs[0];
  assert(p,locks.join(" + ")+" must have an independent route");
  if(locks[0]==="Exe"){
    assert(p.first.memberNames.includes("黑羽"));
    assert(p.second.memberNames.includes("达芙蒂尔"));
  }
}
assert.equal(JSON.stringify(all),fullCopy,"the solver must not edit source guides");
console.log("Mechanics passed:",checked,"active teams,",healers,"with healing,",feasible,"core pairs,",pairCount,"disjoint pairs. Leads:",full.map(selected).join(" / "));
