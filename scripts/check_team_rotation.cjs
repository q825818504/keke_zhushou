// Test actual solver, editor data, and both phases for each maintained guide.
// The fixture owns its state and never reads a player's browser storage.
const assert = require("node:assert/strict");
const {sandbox:s,vm} = require("./team_model_fixture.cjs")();
const run = code=>vm.runInContext(code,s);
const data=run("characterData"), names=run("userTeamNameById"), inv=run("userTeamInvestmentByCharacterId");
const guide=s.window.teamTemplateKnowledge.teams, enabled=guide.filter(t=>t.editorial.active);
const original=JSON.stringify(guide), cast=Object.values(data).filter(c=>c.id!=="tajiduo");
const rotation=s.window.KekeTeamRotation;
const list=t=>Array.from(t.member_character_ids);
const owned=ids=>run("userTeamOwnedNames=new Set("+JSON.stringify(ids.map(i=>names[i]))+")");
const find=(id,...others)=>enabled.find(t=>t.source_core_character_id===id && others.every(i=>list(t).includes(i)));
const gated=enabled.filter(t=>t.editorial.awakening_requirements?.length);
const reset=()=>{for(const key of Object.keys(inv)) delete inv[key];owned(cast.map(c=>c.id));};
const pick=(id,...numbers)=>{
  const a=data[names[id]].knowledge.awakenings;
  inv[id]={awakenings:numbers.map(n=>a[n-1].name)};
};
const full=()=>{for(const c of cast)pick(c.id,1,2,3,4,5,6);inv.anhunqu.copiedSkill=true;};
const text=(rows,id)=>rows.filter(r=>!id||r.id===id).flatMap(r=>r.actions.map(a=>a.text)).join(" ");
const inputs=(rows,id)=>Array.from(rows.filter(r=>r.id===id).flatMap(r=>r.actions.map(a=>a.key)));
const anchor={
  canhong:/魇舞.+离魂错.+血宴入梦时.+焚天烬灭舞/,anhunqu:/最终审判/,dafutier:/见此终幕.+如响斯应|见此终幕.+同振/,
  mingyin:/同调共振/,nixia:/显现惧形.+(将军|留层).+心渊的囚兽/,lingke:/合击|领域内/,
  nanali:/权柄/,zhenhong:/桀骜斗志.+沸血赤红.+天降赤锋.+处决的龙炎/,xiaozhi:/金谷市场.+结算/,
  heiyu:/恳请众魂安息.+渡世死焰.+万火归一/,kaesi:/罪业清偿.+裁断/,exe:/失配拓扑.+导出/,
  bohe:/超级连风爪/,jiuyuan:/情报猎手.+终局清账/,ling:/铭隙鉴刻.+奇零除尽/,
  xun:/今景复映.+浮世来潮/,fadiya:/破灭体验.+痛苦让位于狂喜/,yiluoyi:/象牙门/,yiermu:/一如昨日光景/,
  hasuoer:/闪送.+铁骑速递.+轮转打击/,yi:/潜影追击/,baizang:/判予秋/,haiyue:/华彩唱段.+众声轮唱/,haniya:/音箱.+魔法炮/
};
const pairs={创生:"光灵",覆纹:"咒灵",浊燃:"咒暗",黯星:"暗魂",延滞:"光相",浸染:"相魂"};
let checked=0;
function verify(t,engine) {
  const a=engine.analyze(t);
  assert(a.valid,t.id+" "+a.error);
  const result=engine.timeline(t,a);
  if (a.missingRequirements.length) {assert.equal(result,null);return;}
  const lead=t.source_core_character_id;
  assert(result,t.id);
  for(const rows of [result.first,result.repeat]){
    assert.deepEqual(new Set(Array.from(rows,r=>r.id)),new Set(list(t)),t.id+" all four actors");
    assert.match(text(rows,lead),anchor[lead],t.id+" complete damage sequence");
    let assistCount=0;
    for(const [i,row] of rows.entries()) {
      assert.equal(row.name,names[row.id]);
      assert.equal(row.slot,list(t).indexOf(row.id)+1);
      assert(row.actions.length && row.id!==rows[i-1]?.id);
      for (const key of row.actions) {
        assert(key.text && !/undefined|null|NaN|\{0\}/.test(key.text));
        if (key.key==="援") {
          assert.equal(rows[i-1].id,key.from,t.id+" adjacent assist source");
          const actual=[data[names[key.from]].element,data[row.name].element].sort().join("");
          assert.equal(actual,pairs[key.reaction].split("").sort().join(""),t.id+" legal pair");
          if(key.method==="gift"){
            assert.equal(row.id,"anhunqu");
            assert.match(text([rows[i-2]]),/恶魔的礼物/);
            assert.match(key.text,/5 秒/);
          }else assert.match(text([rows[i-1]]),/100 环合值|环合值已满/,t.id+" bank each gauge");
          assistCount++;
        }
        if(key.method==="link"){
          assert.equal(row.id,"lingke");
          assert.equal(data[names[key.partner]].element,key.reaction==="覆纹"?"咒":"光");
          assert.notEqual(key.key,"援");
        }
        if (key.method==="empathy") {
          assert.equal(row.id,"nixia");
          assert.equal(key.key,"E");
          assert(list(t).some(id=>data[names[id]].element==="暗"));
        }
        if (row.id==="dafutier" && key.key==="E" && /如响斯应/.test(key.text)) assert(assistCount>=2);
      }
    }
    const rx=rows.flatMap(r=>r.actions.map(a=>a.reaction).filter(Boolean));
    if(a.primary==="盈蓄") assert(rx.indexOf("创生")>=0 && rx.indexOf("延滞")>rx.indexOf("创生"));
    else if(a.primary==="失谐") assert(rx.indexOf("浊燃")>=0 && rx.indexOf("黯星")>rx.indexOf("浊燃"));
    else assert(rx.includes(a.primary),t.id+" main reaction present");
    if(a.relay)assert.doesNotMatch(text(rows,"nixia"),/将军消耗/);
    if(lead==="nixia" && !a.relay)assert.match(text(rows,"nixia"),/将军消耗/);
    if (rows===result.repeat) assert.doesNotMatch(text(rows),/入战满|入战 100|入战已有|初始满|首轮|首次直接|入战已满|入战 30/);
    checked++;
  }
}
const normal=s.userTeamMechanics();
for (const t of enabled) verify(t,normal);
assert.equal(gated.length,3);
for(const t of gated) verify(t,s.userTeamMechanics(true,t.editorial.awakening_requirements));
full();
const maxed=s.userTeamMechanics();
const handled=new Set();
for (const t of enabled) {
  verify(t,maxed);
  for(const entry of maxed.timeline(t).active)
    if (entry.label.includes("觉醒")) handled.add(entry.label);
}
assert(handled.size>=40,"named effects must remain wired to real rotations");
reset();
// Try each switch independently. A single high-numbered node never grants
// any other effect or the three/six-slot resonance.
let isolated=0;
for (const c of cast) {
  const eligible=enabled.filter(t=>list(t).includes(c.id));
  if(!eligible.length) continue;
  for(let i=1;i<=c.knowledge.awakenings.length;i++) {
    pick(c.id,i);
    const state=s.userTeamInvestmentState(names[c.id]);
    assert.equal(state.resonance,1);
    assert.deepEqual(Array.from(state.awakenings),[c.knowledge.awakenings[i-1].name]);
    const engine=s.userTeamMechanics();
    for(const t of eligible) verify(t,engine);
    delete inv[c.id];isolated++;
  }
}

// Named nodes change specific triggers, not all actions and not all numbered predecessors.
const demo=find("canhong","anhunqu","lingke","zaowu");
const trace=(t)=>s.userTeamMechanics().timeline(t);
const basic=trace(demo);
assert.match(text(basic.first,"canhong"),/入战 100 环合值/);
assert.match(text(basic.repeat,"canhong"),/补至 100 环合值/);
assert.equal(basic.first.flatMap(x=>x.actions).filter(x=>x.key==="援").length,2);
assert.match(text(basic.first,"lingke"),/共鸣领域.+瞬息全频振.+100 环合值/);
inv.lingke={resonance:5};
assert.equal(JSON.stringify(trace(demo)),JSON.stringify(basic),"old numeric settings must not enable node 5");
pick("lingke",4);
assert(!trace(demo).first.some(r=>r.actions.some(k=>k.method==="link")));
pick("lingke",5);
assert.match(text(trace(demo).first,"lingke"),/瞬息全频振.+覆纹.+共鸣领域/);
assert.equal(trace(demo).first.flatMap(x=>x.actions).filter(x=>x.key==="援").length,1);
assert.equal(s.userTeamInvestmentState("灵可").resonance,1);
pick("lingke",3,5);
assert.match(text(trace(demo).first,"lingke"),/终结已刷新/);
pick("zaowu",5);
assert.deepEqual(inputs(trace(demo).first,"zaowu"),["长E","条件","Q"]);
assert.match(text(trace(demo).first),/浮空成功/);
pick("anhunqu",6);
assert(!trace(demo).repeat.some(r=>r.actions.some(k=>k.method==="gift")));
inv.anhunqu.copiedSkill=true;
assert(!trace(demo).first.some(r=>r.actions.some(k=>k.method==="gift")),"use the one-off gauge for the first pass");
assert(trace(demo).repeat.some(r=>r.actions.some(k=>k.method==="gift")),"save a gauge on repeat");
assert.doesNotMatch(text(trace(demo).repeat,"anhunqu"),/起床气加载中/);
reset();
const exe=find("exe","heiyu","zaowu","lingke");
assert.match(text(trace(exe).first),/增攻 15 秒/);
pick("heiyu",4);
assert.match(text(trace(exe).first),/增攻 25 秒/);
assert.doesNotMatch(s.userTeamMechanics().analyze(exe).assists.join(" "),/黑羽开终结（15秒）/);
pick("exe",3);
assert.match(text(trace(exe).first,"exe"),/先减暗抗.+重新攒帧.+失配拓扑/);
reset();
const front=find("nixia","anhunqu","haniya","adeler");
const relay=find("nixia","heiyu","dafutier","hasuoer");
assert.match(text(trace(front).first),/诱发恐惧.+超共感.+显现惧形.+将军消耗/);
pick("nixia",1);
assert.doesNotMatch(text(trace(front).first,"nixia"),/诱发恐惧/);
assert.match(text(trace(front).repeat,"nixia"),/诱发恐惧/);
assert.match(text(trace(relay).first),/留层离场.+葬羽冥.+浸染.+回场/);
assert.deepEqual(Array.from(trace(relay).windows),["黯星 5 秒","浸染 20 秒（强化）"]);
const solo=find("dafutier","canhong","nixia","yiluoyi");
assert.match(text(trace(solo).first,"dafutier"),/同振未满/);
assert.equal(trace(solo).first.flatMap(r=>r.actions).filter(k=>k.key==="援").length,1);
reset();
pick("kaesi",6);
const k=find("kaesi","ling","hasuoer","yiluoyi");
assert.match(text(trace(k).first,"kaesi"),/罪状已回满 1000/);
assert.deepEqual(Array.from(trace(k).windows),["延滞 12 秒（强化）"]);
const lead=find("mingyin","heiyu","yiermu","yiluoyi");
pick("mingyin",1,4,5);
assert.match(text(trace(lead).first,"mingyin"),/入战 30 弦能/);
assert.match(text(trace(lead).repeat,"mingyin"),/连打攒满 30/);
pick("yiermu",5);
assert.match(text(trace(lead).first,"yiermu"),/入战效果就绪时已有 100 环合值/);
assert.doesNotMatch(text(trace(lead).first,"yiermu"),/离去的人们/);
assert.match(text(trace(lead).repeat,"yiermu"),/离去的人们/);
pick("yiermu",1,5);
assert.match(text(trace(lead).first,"yiermu"),/对你说再见.+一如昨日光景/);
pick("xiaozhi",5);
assert.match(text(trace(find("xiaozhi")).first),/入战已满金谷/);
assert.match(text(trace(find("xiaozhi")).repeat),/失乡剑术/);
reset();
const old=s.window.teamGuideStore;
const grant=(t)=>{ for(const id of list(t)) inv[id]=rotation.preview(data[names[id]],t.editorial.awakening_requirements); };
for (const t of gated) {
  const pinned=names[t.source_core_character_id];
  const spare=[find("zhenhong","yiermu","yi","jiuyuan"),find("kaesi","ling","hasuoer","heiyu")];
  assert(spare.every(Boolean));
  assert.equal(new Set([t,...spare].flatMap(list)).size,12);
  const records=[t,...spare];
  s.window.teamGuideStore={all:()=>records};
  const locks=[pinned,"真红","卡厄斯"];
  assert.equal(s.userTeamRecommendPlans(pinned).length,0);
  assert.equal(s.userTeamRecommendPairs(locks.slice(0,2)).total,0);
  const miss=s.userTeamRecommendTriples(locks);
  assert(miss.missingRequirements.length);
  assert.equal(miss.total,0);
  grant(t);
  const unlocked=s.userTeamRecommendPlans(pinned)[0];
  assert.equal(unlocked?.id,t.id);
  assert(unlocked.timeline.required.length);
  assert.equal(s.userTeamRecommendPairs(locks.slice(0,2)).total,1);
  assert.equal(s.userTeamRecommendTriples(locks).total,1);
  assert.equal(s.userTeamRecommendTriples().total,1);
  for(const required of t.editorial.awakening_requirements) {
    const v=inv[required.character_id];
    if(required.awakening) v.awakenings=[];
    else if(required.skill) v.copiedSkill=false;
    else v.resonance=0;
    assert(!s.userTeamRecommendPlans(pinned).length);
    assert.equal(s.userTeamRecommendTriples().total,0);
    grant(t);
  }
  reset();
}
s.window.teamGuideStore=old;
const custom=requirements=>({...demo,editorial:{...demo.editorial,awakening_requirements:requirements}});
const req={character_id:"lingke",awakening:"向全频段呼唤爱！"};
for(const r of [null,{},[null],[req,req],[{...req,awakening:"不存在"}],[{...req,character_id:"nixia"}],
    [{...req,resonance:3}],[{character_id:"lingke",resonance:2}],[{character_id:"lingke",skill:"恶魔的礼物"}]])
  assert(!s.userTeamMechanics().analyze(custom(r)).valid,JSON.stringify(r));
const needsBoth=custom([req,{character_id:"lingke",resonance:3}]);
pick("lingke",5);
assert.equal(s.userTeamMechanics().analyze(needsBoth).missingRequirements.length,1);
pick("lingke",1,3,5);
assert(trace(needsBoth));
const definition=data["灵可"].knowledge.awakenings[4];
const saved=definition.description;
definition.description="资料修订中";
assert.equal(s.userTeamMechanics().analyze(needsBoth).valid,false);
assert(!trace(demo).first.some(row=>row.actions.some(k=>k.method==="link")));
definition.description=saved;
reset();
// Compiled neutral scores are only hints. A stale score must never bypass a new gate.
const spec=gated[0];
owned(list(spec));
s.window.kekeTeamRatings=guide.map(t=>[t.id,2,888]);
assert.equal(s.userTeamRecommendPlans(names[spec.source_core_character_id]).length,0);
grant(spec);
const ready=s.userTeamRecommendPlans(names[spec.source_core_character_id])[0];
assert(ready.score!==888 && ready.timeline.required.length);
assert.equal(JSON.stringify(guide),original);
console.log("Timeline checks passed:",enabled.length,"active guides,",isolated,"isolated node profiles,",handled.size,"named effects,",checked,"phase checks, named gates, late switches, resource constraints and missing conditions in 1/2/3-team solves.");
