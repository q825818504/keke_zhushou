// Run identical inputs against a separate checkout. The reference never writes data.
const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const current = path.resolve(__dirname,"..");
const reference = path.resolve(process.argv[2]);
assert.notEqual(current,reference,"supply the original checkout");
const at = (root,name) => require(path.join(root,name));

function comparisons() {
  const hash=createHash("sha256");
  let samples=0,bytes=0;
  return {
    match(label,a,b) {
      const before=JSON.stringify(a), after=JSON.stringify(b);
      if(before!==after) {
        let pos=0;
        while(before[pos]===after[pos])pos++;
        throw Error(label+" differs at "+pos+": "+before.slice(pos,pos+80)+" / "+after.slice(pos,pos+80));
      }
      samples++;
      bytes+=Buffer.byteLength(before);
      hash.update(before);
    },
    result:()=>({samples,bytes,sha256:hash.digest("hex")})
  };
}

function teams(n) {
  const test=comparisons();
  const models=[reference,current].map(root=>at(root,"scripts/team_model_fixture.cjs")().sandbox);
  const characters=vm.runInContext("characterData",models[0]);
  const names=Object.keys(characters);
  let seed=0x1753;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function sample(size) {
    const pool=[...names];
    return Array.from({length:size},()=>pool.splice(Math.floor(random()*pool.length),1)[0]);
  }
  for(let i=0;i<n;i++) {
    const owned=i%4===0 ? names : sample(Math.floor(random()*(names.length+1)));
    const locks=i<8 ? [] : sample(i%4);
    const blocked=i%5<2 ? [] : sample(i%6);
    const investments=i%3===0 ? {} : Object.fromEntries(Object.values(characters).map(c=>
      [c.id,{resonance:Math.floor(random()*7),hasSignatureArc:random()>.5}]));
    for(const model of models) {
      vm.runInContext("userTeamOwnedNames=new Set("+JSON.stringify(owned)+");"+
        "userTeamInvestmentByCharacterId="+JSON.stringify(investments),model);
    }
    for(const count of [1,2,3]) {
      const pins=locks.slice(0,count);
      const limit=i<8 ? i%4 : Math.floor(random()*5);
      test.match("teams "+i+" x "+count,...models.map(m=>count===1
        ? m.userTeamRecommendPlans(pins[0],new Set(blocked),limit)
        : m.userTeamRecommendGroups(count,pins,limit,new Set(blocked))));
    }
  }
  return test.result();
}

function loadout(n) {
  const test=comparisons();
  const engines=[reference,current].map(root=>{
    const box={window:{}};
    vm.runInNewContext(fs.readFileSync(path.join(root,"cassette_scoring.js"),"utf8"),box);
    return {scoring:box.window.KekeCassetteScoring,solver:at(root,"drive_layout_solver.js"),optimizer:at(root,"loadout_optimizer.js")};
  });
  const data=path.join(current,"data/knowledge");
  const tapes=at(data,"encyclopedia/sky_curtains.json"),drivers=at(data,"encyclopedia/driver_blocks.json");
  const roles=fs.readdirSync(path.join(data,"characters")).filter(f=>f.endsWith(".json")).sort()
    .map(f=>at(data,"characters/"+f)).filter(r=>r.terminal?.layout?.active_slots?.length);
  const stats=["暴击率","暴击伤害","攻击力百分比","环合强度","移动速度","生命值","倾陷强度","防御力","通用伤害增强","暴击伤害","元素伤害加成","全伤害增强","攻击力"];
  const picks=index=>[0,1,3,6].map(v=>({name:stats[(v+index)%stats.length],is_percent:index%2===1,value:(v+index)/960}));
  function fixture(i,size) {
    const terminal=roles[i%roles.length].terminal, suit=tapes.items[(i+3)%12];
    const cassette={...suit,terminal,recommended_main_affixes:[{name:"暴击率",priority:5},{name:"攻击力百分比",priority:4}],
      recommended_sub_affixes:stats.slice(0,4+i%8).map((name,k)=>({name,priority:(k+i)%5+1}))};
    const items=Array.from({length:size},(_,k)=>{
      const id=String(k),owner=k%7===0?1:k%11===0?2:null,rarity=["gold","A","Purple","blue","5","orange","紫"][k%7];
      const item={id,owner,rarity,main_stats:picks(k),sub_attributes:picks(k+i)};
      if(k%5===0)return {...item,category:"tape",name:k%10===0?suit.name:tapes.items[k%12].name};
      const shape=engines[0].solver.definitions[k%12];
      return {...item,category:"drive",cells:shape.cells.map(c=>[...c]),name:shape.id};
    });
    const snapshot={characters:[{character_id:1,board:terminal.layout.active_slots.map(s=>[s.row,s.column])}],items};
    return {snapshot,characterId:1,cassette,driverCatalog:drivers,tapeCatalog:tapes,excludeOthers:i%2===0,protectedOwners:i%7===0?[2]:[]};
  }
  function optimize(engine,options) {
    try{return engine.optimizer.optimize(options,engine.scoring);}
    catch(error){return {error:error.message};}
  }
  let solved=0;
  for(let i=0;i<n;i++){
    const f=fixture(i,120+(i%5)*27);
    for(const maxNodes of [1,31,365,2000000]) {
      const results=engines.map(e=>optimize(e,{...f,maxNodes}));
      if(!results[0].error)solved++;
      test.match("optimize "+i+" / "+maxNodes,...results);
    }
    for(const rankBy of ["passive_first","passive_strict","score_first","equipment_first"]){
      test.match(rankBy+" "+i,...engines.map(e=>e.solver.generateCandidates({
        terminal:f.cassette.terminal,required:f.cassette.set_requirements.required_drives,
        allowPartial:i%2===1,layoutsPerProfile:i%3+1,rankBy,limit:i%10+1,maxNodes:[35,1270,500000][i%3]
      })));
    }
    test.match("rank "+i,...engines.map(e=>e.scoring.rank(f.snapshot.items,f.cassette,tapes.items[i%12])));
  }
  assert(solved>0);
  const f=fixture(3,2400);
  const [a,b]=engines.map(e=>optimize(e,f));
  assert(Number.isFinite(a.total));
  test.match("2400 items",a,b);
  function measure(fn) {
    const times=[[],[]];
    for(let i=0;i<24;i++) for(const k of [i%2,1-i%2]) {
      const start=performance.now();
      fn(engines[k]);
      if(i>=3)times[k].push(performance.now()-start);
    }
    return times.map(series=>+series.sort((x,y)=>x-y)[10].toFixed(2));
  }
  return {...test.result(),solved,large:{total:a.total,nodes:a.nodes,
    optimize:measure(e=>optimize(e,f)),rank:measure(e=>e.scoring.rank(f.snapshot.items,f.cassette,tapes.items[6]))}};
}

console.log(JSON.stringify({teams:teams(Number(process.argv[3]||100)),
  loadout:loadout(Number(process.argv[4]||24))},null,2));
