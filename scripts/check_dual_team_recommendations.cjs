const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./team_model_fixture.cjs');
let checks = 0;
function fixture() {
  const {sandbox:s, vm} = load();
  const names = 'ABCDEFGHIJKL'.split('');
  vm.runInContext(`Object.keys(characterData).forEach(n=>delete characterData[n]); Object.keys(userTeamNameById).forEach(id=>delete userTeamNameById[id]);`,s);
  for (const [i,n] of names.entries()) vm.runInContext(`characterData['${n}']={id:'${n}',role:'${['主C','副C','辅助','治疗'][i%4]}',element:'光',rarity:'B',rating:'T4',knowledge:{mechanism_facts:{}}};userTeamNameById['${n}']='${n}';`,s);
  vm.runInContext(`userTeamOwnedNames=new Set(${JSON.stringify(names)})`,s);
  const records=[];s.window.teamGuideStore={all:()=>records};
  const record=(id,core,members,order=0)=>({id,source_core_character_id:core,member_character_ids:members.split(''),source_order:order,editorial:{active:true}});
  const add=(...args)=>{const row=record(...args);records.push(row);return row;};
  const pool=names=>vm.runInContext(`userTeamOwnedNames=new Set(${JSON.stringify(names)})`,s);
  const pairs=(locks=[],limit=3)=>s.userTeamRecommendPairs(locks,limit);
  return {s,vm,records,add,pool,pairs};
}
function valid(result,locks=[],pool=null){
  assert(result.pairs.length<=3);
  for(const {first,second} of result.pairs){
    assert.equal(new Set([...first.memberNames,...second.memberNames]).size,8);
    assert.notEqual(first.coreName,second.coreName);
    for(const p of [first,second]){assert.equal(p.memberNames.length,4);assert(p.memberNames.includes(p.coreName));assert.notEqual(p.sourceRecord.editorial.active,false);if(pool)assert(p.memberNames.every(n=>pool.includes(n)));}
    if(locks[0])assert.equal(first.coreName,locks[0]);if(locks[1])assert.equal(second.coreName,locks[1]);
  }
}
{
 const f=fixture();f.add('dead1','A','AEBC',1);f.add('dead2','A','AEBD',2);f.add('dead3','A','AECD',3);f.add('fourth','A','ABCD',4);f.add('partner','E','EFGH');
 const r=f.pairs(['A','E']);valid(r,['A','E']);assert.equal(r.pairs.length,1);assert.equal(r.pairs[0].first.id,'fourth');
 assert.equal(f.s.userTeamBuildPlans('A').length,3,'single-team truncation unchanged');checks++;
 const reverse=f.pairs(['E','A']);valid(reverse,['E','A']);assert.equal(reverse.pairs[0].second.id,'fourth');checks++;
 const one=f.pairs(['A']);valid(one,['A']);assert(one.pairs.length);checks++;
 const unlocked=f.pairs();valid(unlocked);assert.equal(unlocked.total,1,'mirror pairs removed');checks++;
 f.records.find(t=>t.id==='partner').editorial.active=false;assert.equal(f.pairs(['A','E']).reason,'second');checks++;
}
{
 const f=fixture();f.add('first','A','ABCD');f.add('second','E','EBCF');const r=f.pairs(['A','E']);assert.equal(r.reason,'conflict');assert.deepEqual(Array.from(r.conflictNames),['B','C']);assert.equal(r.pairs.length,0);checks++;
 f.pool(['A','E','F','G','H']);assert.equal(f.pairs(['A','E']).reason,'first');assert.deepEqual(Array.from(f.pairs(['A','E']).missingNames),['B','C','D']);checks++;
 f.pool(['A','B','C','D','E']);const missing=f.pairs(['A','E']);assert.equal(missing.reason,'second');assert.deepEqual(Array.from(missing.missingNames),['F']);checks++;
 assert.equal(f.pairs(['A','A']).reason,'locks');checks++;
 assert.equal(f.pairs(['L','E']).reason,'first','locked core is not substituted');checks++;
}
{
 const f=fixture();f.add('dup','A','ABBC');f.add('outside','A','BCDE');f.add('unknown','A','ABCZ');f.add('disabled','A','ABCD').editorial.active=false;f.add('good','E','EFGH');
 assert.equal(f.pairs(['A','E']).reason,'first');assert.equal(f.s.userTeamBuildPlans('A').length,0);checks++;
 f.records.length=0;assert.equal(f.pairs().pairs.length,0);assert.equal(f.s.userTeamRecommendPlans().length,0);checks++;
}
{
 const f=fixture();f.add('balanced','A','ABCD',1);f.add('unbalanced','A','AIJK',0);f.add('other','E','EFGH');
 assert.equal(f.pairs(['A','E']).pairs[0].first.id,'balanced');
 const before=JSON.stringify(f.pairs(['A','E']).pairs.map(p=>[p.id,p.weakest,p.total]));
 f.vm.runInContext("Object.values(characterData).forEach((c,i)=>{c.rarity=i%2?'S':'B';c.rating=i%2?'T0':'T4';});",f.s);
 assert.equal(JSON.stringify(f.pairs(['A','E']).pairs.map(p=>[p.id,p.weakest,p.total])),before);checks++;
}
{
 const f=fixture();f.add('first','A','ABCD',1);f.add('alternative','A','AJKL',2);f.add('other','E','EFGH');
 assert.equal(f.pairs(['A','E']).pairs[0].first.id,'first');
 f.vm.runInContext("userTeamInvestmentByCharacterId={J:{resonance:6,hasSignatureArc:true}}",f.s);
 assert.equal(f.pairs(['A','E']).pairs[0].first.id,'alternative','reported investment breaks a structural tie');checks++;
 f.add('third','A','ABCJ',3);f.add('fourth','A','ABCK',4);assert(f.pairs(['A','E']).total>3);assert.equal(f.pairs(['A','E']).pairs.length,3);assert.equal(f.pairs(['A','E'],99).pairs.length,3);checks++;
}
// Actual maintained overrides, not just imported source teams.
{
 const {sandbox:s,vm,root}=load();vm.runInContext(fs.readFileSync(path.join(root,'team_manager.js'),'utf8').split('let guideDraft =')[0],s);
 const names=vm.runInContext('Object.keys(characterData)',s);
 vm.runInContext(`userTeamOwnedNames=new Set(${JSON.stringify(Array.from(names))})`,s);
 const idOf=n=>vm.runInContext('characterData['+JSON.stringify(n)+'].id',s);
 // 缺人/冲突改用受控维护记录：真实资料每队都有几十条阵容，单一角色已不再是必需件，
 // 拿真实数据断言“移除某人必 conflict”会随资料扩张而失真。
 const original=s.window.teamGuideStore;
 const stubTeam=(core,members,id)=>({id,source_core_character_id:idOf(core),member_character_ids:members.map(idOf),editorial:{active:true}});
 s.window.teamGuideStore={all:()=>[
   stubTeam('残虹',['残虹','白藏','黑羽','阿德勒'],'stub-first'),
   stubTeam('安魂曲',['安魂曲','白藏','黑羽','哈尼娅'],'stub-second')]};
 const conflict=s.userTeamRecommendPairs(['残虹','安魂曲']);
 assert.equal(conflict.pairs.length,0,'共享成员的两队不成立');assert.equal(conflict.reason,'conflict');
 s.window.teamGuideStore={all:()=>[
   stubTeam('残虹',['残虹','白藏','黑羽','阿德勒'],'stub-first'),
   stubTeam('安魂曲',['安魂曲','哈尼娅','早雾','伊洛伊'],'stub-second')]};
 assert.equal(s.userTeamRecommendPairs(['残虹','安魂曲']).pairs.length,1,'无重叠时必须给出配对');
 const short=['残虹','白藏','黑羽'];
 vm.runInContext(`userTeamOwnedNames=new Set(${JSON.stringify(Array.from(names).filter(n=>!['阿德勒','哈尼娅','早雾','伊洛伊'].includes(n)))})`,s);
 s.window.teamGuideStore={all:()=>[
   stubTeam('残虹',['残虹','白藏','黑羽','阿德勒'],'stub-first'),
   stubTeam('安魂曲',['安魂曲','哈尼娅','早雾','伊洛伊'],'stub-second')]};
 const partial=s.userTeamRecommendPairs(['残虹','安魂曲']);
 assert.equal(partial.pairs.length,0,'缺成员时不得凑出双队');assert.equal(partial.reason,'first');
 s.window.teamGuideStore=original;checks+=3;
 vm.runInContext(`userTeamOwnedNames=new Set(${JSON.stringify(Array.from(names))})`,s);
 const present=s.userTeamRecommendPairs(['残虹','安魂曲']);valid(present,['残虹','安魂曲']);assert(present.pairs.length);
 assert(present.pairs.every(p=>!p.first.memberNames.some(n=>p.second.memberNames.includes(n))),'双队成员必须互斥');checks++;
 // Independent oracle: enumerate the full enabled catalog with no preselection
 // or top-k cutoff. Check both the number of physical partitions and the optimum.
 const auto = new Set('真红 小吱 娜娜莉 薄荷 卡厄斯 明音凛 残虹 白藏 安魂曲 黑羽 海月 Exe 妮夏'.split(' '));
 const roster=vm.runInContext('userTeamNameById',s);
 const model=s.userTeamMechanics();
 const key=t=>Array.from(t.member_character_ids).sort().join('/');
 const entry=t=>({lead:roster[t.source_core_character_id],ids:t.member_character_ids,key:key(t),score:model.analyze(t)});
 const records=original.all().filter(t=>t.editorial.active && !t.editorial.awakening_requirements?.length).map(entry);
 const ok=(rec,pin)=>{
   if(pin)return pin===rec.lead;
   if(!auto.has(rec.lead))return false;
   if(rec.lead==='薄荷'&&rec.ids.some(id=>['nanali','canhong','baizang'].includes(id)))return false;
   if(rec.lead==='海月'&&rec.ids.some(id=>['anhunqu','nixia'].includes(id)))return false;
   return true;
 };
 const partition=(x,y)=>[x,y].sort().join('|');
 const metrics=(x,y)=>[Math.min(x.priority,y.priority),x.priority+y.priority,Math.min(x.quality,y.quality),x.quality+y.quality];
 const ahead=(a,b)=>a.some((v,i)=>v>b[i]&&a.slice(0,i).every((w,j)=>w===b[j]));
 for(const [excluded,locks] of [
   [[],[]],[[],['残虹']],[[],['残虹','安魂曲']],[[],['安魂曲','残虹']],[[],['达芙蒂尔']],[[],['伊洛伊']],[[],['曳尔沐','零']],
   [['卡厄斯','哈索尔','Exe'],[]],[['卡厄斯','哈索尔','Exe'],['残虹']],
   [['黑羽','真红','残虹'],[]],[['伊洛伊','早雾'],['Exe']],[['明音凛','黑羽'],['真红','妮夏']]
 ]){
   const owned=Array.from(names).filter(n=>!excluded.includes(n));
   vm.runInContext('userTeamOwnedNames=new Set('+JSON.stringify(owned)+')',s);
   const r=s.userTeamRecommendPairs(locks);
   valid(r,locks,owned);
   assert.deepEqual(JSON.parse(JSON.stringify(r)),JSON.parse(JSON.stringify(s.userTeamRecommendPairs(locks))));
   const allowed=records.filter(t=>t.ids.every(id=>owned.includes(roster[id])));
   const seen=new Set();
   let best=null;
   for(const x of allowed.filter(t=>ok(t,locks[0])))for(const y of allowed.filter(t=>ok(t,locks[1]))){
     if(x.ids.some(id=>y.ids.includes(id)))continue;
     seen.add(partition(x.key,y.key));
     const score=metrics(x.score,y.score);
     if(!best||ahead(score,best))best=score;
   }
   assert.equal(r.total,seen.size,'count distinct disjoint 4+4 partitions, including every valid combination');
   assert.equal(r.pairs.length,Math.min(3,seen.size));
   const unique=new Set();
   for(const {first:x,second:y} of r.pairs){
     const k=partition(key(x.sourceRecord),key(y.sourceRecord));
     assert(seen.has(k) && !unique.has(k),'no mirror pairs or relabeled duplicate squads');
     unique.add(k);
     if(!locks[0])assert.equal(x.mechanics.leadMode,'auto');
     if(!locks[1])assert.equal(y.mechanics.leadMode,'auto');
   }
   if(best)assert.deepEqual(metrics(r.pairs[0].first.mechanics,r.pairs[0].second.mechanics),best);
   checks++;
 }
}
// Same four people and alternate leads count once. Explicit locks still select
// the requested rotation even when its roster also has another lead.
{
 const f=fixture();
 f.add('preferred','A','AEBC',1);f.add('other-lead','E','EBCA',5);f.add('other','I','IJKL');
 const r=f.pairs();valid(r);assert.equal(r.total,1);assert.equal(r.pairs.length,1);
 assert.equal(f.pairs(['I']).total,1);
 assert.equal(f.pairs(['E','I']).pairs[0].first.id,'other-lead');
 assert.equal(f.pairs(['I','E']).pairs[0].second.id,'other-lead');
 assert.equal(f.s.userTeamRecommendPlans().length,2);
 checks++;
}
console.log(`Joint team checks passed: ${checks} scenarios, full enumeration oracle, locked cores, fourth candidate, conflict diagnostics, balance, rarity independence, investment, and actual 残虹＋安魂曲 roster.`);
