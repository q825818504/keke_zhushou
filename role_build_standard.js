/* Offline role build from explicitly selected saved DLL or OCR inventory data. */
window.KekeRoleBuildStandard = (() => {
  let tab = "calculate", snapshot = null, account = "", selectedSource = "", sourceOptions = [], accountProfiles = [], inventoryToken = "", message = "", generation = 0, selectedRoleId = "", query = "", loading = false;
  let calculating = false, proposal = null, excludeOthers = true, actionBusy = false, actionMessage = '', operationPreview = null, job = null;
  let pollTimer=null, pollGeneration=0, globalNotice='';
  let calculationSnapshot=null;
  const root = () => document.querySelector("#userRoleBuildRoute");
  const {esc, nameKey, score, request, avatar, tapeCatalogFor} = window.KekeRoleView;
  const {assessment, driveCatalog, details, actionPanel, present, startSearch, stopSearch} = window.KekeRoleView.create({
    snapshot:()=>snapshot, shapeId:item=>solverShapeId(item), boardLabel:()=>'当前已读取驱动盘面', standard:true, perform
  });
  function roles() {
    const library = typeof characterData === "undefined" ? [] : Object.entries(characterData);
    return library.filter(([, data]) => data?.id && String(data.id) !== 'tajiduo').map(([name, data]) => {
      const active = data.knowledge?.terminal?.layout?.active_slots || data.knowledge?.recommended?.cassette?.terminal?.layout?.active_slots || [];
      let board = active.filter(slot => Number.isInteger(slot?.row) && Number.isInteger(slot?.column)).map(slot => [slot.row, slot.column]);
      // The encyclopedia can center the playable board on a larger canvas.
      if (board.some(([row, column]) => row > 5 || column > 5)) {
        const firstRow = Math.min(...board.map(([row]) => row));
        const firstColumn = Math.min(...board.map(([, column]) => column));
        board = board.map(([row, column]) => [row - firstRow + 1, column - firstColumn + 1]);
      }
      if (board.some(([row, column]) => row < 1 || column < 1 || row > 5 || column > 5)) board = [];
      return { id: String(data.id), name, data, native: { character_id: String(data.id), board }, cassette: data.knowledge?.recommended?.cassette };
    });
  }

  const SOURCE_SHAPES = {
    H_2:[[0,0],[0,1]], V_2:[[0,0],[1,0]], H_3:[[0,0],[0,1],[0,2]], V_3:[[0,0],[1,0],[2,0]],
    L_3_TL:[[0,0],[0,1],[1,0]], L_3_TR:[[0,0],[0,1],[1,1]], L_3_BL:[[0,0],[1,0],[1,1]], L_3_BR:[[0,1],[1,0],[1,1]],
    H_4:[[0,0],[0,1],[0,2],[0,3]], V_4:[[0,0],[1,0],[2,0],[3,0]],
    Trap_4_H:[[0,1],[0,2],[1,0],[1,1]], Trap_4_V:[[0,1],[1,0],[1,1],[2,0]]
  };
  const SHAPE_ALIASES = {hen2:'H_2',hen3:'H_3',hen4:'H_4',heng2:'H_2',heng3:'H_3',heng4:'H_4',shu2:'V_2',shu3:'V_3',shu4:'V_4',z3:'Trap_4_H',z4:'Trap_4_V',zhijiao1:'L_3_BL',zhijiao2:'L_3_TL',zhijiao3:'L_3_TR',zhijiao4:'L_3_BR'};
  const SOLVER_SHAPE_IDS = {H_2:'cell2_style1_1',V_2:'cell2_style2_1',H_3:'cell3_style1_1',V_3:'cell3_style2_1',L_3_TL:'cell3_style3_1',L_3_TR:'cell3_style4_1',L_3_BL:'cell3_style5_1',L_3_BR:'cell3_style6_1',H_4:'cell4_style1_1',V_4:'cell4_style2_1',Trap_4_H:'cell4_style5_1',Trap_4_V:'cell4_style6_1'};
  const NATIVE_ORIGINS={hen3:[0,-1],hen4:[0,-1],shu3:[-1,0],shu4:[-1,0],z3:[0,-1],z4:[-1,0],zhijiao4:[0,-1]};
  function sourceShape(value) {
    const key=String(value||'').replace(/^EquipmentGeometry_/i,'');
    return SOURCE_SHAPES[key]?key:(SHAPE_ALIASES[key.replace(/[^a-z0-9]/gi,'').toLowerCase()]||key);
  }
  const solverShapeId = item => SOLVER_SHAPE_IDS[sourceShape(item?.shape||item?.shape_id)]||'';
  function attributes(value) {
    const normalize=(name,raw)=>{
      if(name&&typeof name==='object')return {...name,name:name.name||name.names?.zh_cn||name.names?.zh_CN||name.property_id||name.id};
      const text=String(name||'');
      const val=raw&&typeof raw==='object'?Number(raw.value):Number(raw);
      const isPercent=/[%％]|百分比/.test(text)||raw?.is_percent===true||raw?.percent===true;
      // OCR maps store displayed percentage points; DLL arrays store fractions.
      return {name:text,value:Number.isFinite(val)?(isPercent?val/100:val):undefined,is_percent:isPercent};
    };
    if(Array.isArray(value))return value.map(row=>Array.isArray(row)?normalize(row[0],row[1]):normalize(row,undefined));
    if(value&&typeof value==='object')return Object.entries(value).map(([name,raw])=>normalize(name,raw));
    if(typeof value==='string'&&value.trim())return [normalize(value.trim(),undefined)];
    return [];
  }
  function normalizeItem(record) {
    const parser=record.parser_result||{};
    const legacy=sourceShape(record.shape||parser.shape_id);
    const shape=Object.hasOwn(SOURCE_SHAPES,legacy) ? SOURCE_SHAPES[legacy] : undefined;
    const main=record.main_attributes||record.inferred_main_attributes||parser.main_stats;
    const subs=record.sub_attributes||parser.sub_stats;
    const setName=record.name||parser.set_name||'';
    const row={id:record.instance_id,category:record.category,name:setName,shape:record.shape||parser.shape_id,
      cells:shape,rarity:record.rarity_candidate||record.rarity||parser.quality,level:record.level,main_stats:attributes(main),sub_stats:attributes(subs),
      owner:record.is_equipped===false?null:record.equipped_character_id||null,placement:null,locked:record.is_locked,discarded:record.is_discarded,label:record.category==='tape'?'空幕':'驱动'};
    if(record.placement){
      const origin=NATIVE_ORIGINS[String(record.shape||'').replace(/^EquipmentGeometry_/i,'').toLowerCase()]||[0,0];
      row.placement={row:record.placement.row+origin[0],column:record.placement.column+origin[1]};
    }
    if(record.category==='tape'){
      const catalog=tapeCatalogFor({name:setName});
      row.cassette_id=catalog?.id;
    }
    return row;
  }
  function plansKey(accountKey=account,sourceKey=selectedSource,savedAt=snapshot?.saved_at) { return `keke-role-build-v16:${encodeURIComponent(accountKey)}:${encodeURIComponent(sourceKey)}${sourceKey==='native'?':'+encodeURIComponent(savedAt||'unknown'):''}`; }
  function loadPlans(accountKey=account,sourceKey=selectedSource,savedAt) {
    try { const value=JSON.parse(localStorage.getItem(plansKey(accountKey,sourceKey,savedAt))||'{}');return value&&typeof value==='object'?value:{}; }
    catch { return {}; }
  }
  function savePlans() { if(account&&selectedSource)localStorage.setItem(plansKey(),JSON.stringify(snapshot?.saved_plans||{})); }

  function freezePlanItems(plan,context){
    const ids=new Set([plan.core,...(plan.modules||[]).map(row=>row.id)]);
    return {account_uid:context.account_uid,saved_at:context.saved_at,
      items:JSON.parse(JSON.stringify((context.items||[]).filter(item=>ids.has(item.id))))};
  }
  function refreshSavedView(){
    const context=calculationSnapshot||snapshot||{items:[],account,source_id:selectedSource};
    const plans=loadPlans(account,selectedSource,context.saved_at),items=new Map();let migrated=false;
    for(const plan of Object.values(plans)){
      // Older plans stored only IDs. Hydrate once from the calculation cache;
      // game view itself never fetches or substitutes current inventory data.
      if(!plan.saved_snapshot){plan.saved_snapshot=freezePlanItems(plan,context);migrated=true;}
      const byId=new Set((plan.saved_snapshot.items||[]).map(item=>item.id));
      if(!byId.has(plan.core)||!Array.isArray(plan.modules)||plan.modules.some(row=>!byId.has(row.id))){
        plan.valid=false;plan.reason='保存方案的装备资料不完整，请返回计算配装重新计算并保存';
      }
      for(const item of plan.saved_snapshot.items||[])items.set(item.id,item);
    }
    snapshot={...context,items:[...items.values()],saved_plans:plans,ready:Object.keys(plans).length>0};
    if(migrated)savePlans();
    loading=false;message='这里只显示本机已保存方案；请到计算配装创建或更新方案。';
  }
  function switchTab(next){
    if(next===tab)return;
    clearCalculation();operationPreview=null;globalNotice='';actionMessage='';++generation;
    if(next==='game'){
      calculationSnapshot=snapshot;tab='game';
      try{refreshSavedView();}catch(error){message=error.message;snapshot={items:[],saved_plans:{}};loading=false;}
      paint();
    }else{tab='calculate';snapshot=calculationSnapshot;calculationSnapshot=null;load(account,selectedSource);}
  }

  function clearCalculation() {
    stopSearch(); calculating=false; proposal=null; operationPreview=null;
  }

  function actions(role) {
    const disabled=loading||calculating||actionBusy||job?.running;
    const saved=snapshot?.saved_plans?.[role.id];
    const preview=operationPreview;
    const operationStatus=job?`<div class="rb-operation-status" role="status">${esc(job.message)}${job.completed?` · 已执行 ${esc(job.completed)} 个操作`:''}${job.running?'<button type="button" class="rb-button" data-build-cancel>停止后续输入</button>':''}${job.error?`<p>${esc(job.error)}</p>`:''}</div>`:'';
    const aliasControl=tab==='game'?`<label class="rb-alias-field">游戏内角色名（可选）<input type="text" maxlength="40" data-role-alias value="${esc(document.body.classList.contains("guide-demo") ? "" : localStorage.getItem(`keke-role-alias:${role.id}`)||'')}" placeholder="OCR 名称不同于图鉴时填写"></label>`:'';
    return actionPanel(role,{tab,disabled,calculating,excludeOthers,proposal,operationStatus,actionMessage,
      alias:aliasControl, extra:tab==='game' ? `${saved?`<button type="button" class="rb-button rb-delete-plan" data-build-delete aria-label="删除${esc(role.name)}的已保存方案" ${disabled?'disabled':''}>删除此方案</button>`:''}` : '',
      operation:preview?`<div class="rb-operation-preview"><h3>游戏内逐步装配确认</h3><p>将使用选中的离线快照筛选 ${preview.total} 件装备，再拖放到角色盘面。执行期间请保持异环在前台。</p><ol>${preview.items.map(item=>`<li>${esc(item.label)} · ${esc(item.name)}${item.shape?` · ${esc(item.shape)}`:''}</li>`).join('')}</ol><p class="rb-muted">自动操作开始前有 3 秒切回游戏；每次输入都会核对前台游戏窗口。相同属性的装备可能无法唯一定位，请执行前核对快照数据。</p><button class="rb-button rb-button-primary" type="button" data-build-execute ${disabled?'disabled':''}>确认并开始逐步装配</button><button class="rb-button" type="button" data-build-dismiss ${disabled?'disabled':''}>返回</button></div>`:''
    });
  }

  function calculate(role) {
    clearCalculation(); calculating=true; actionMessage=''; if(!job?.running)job=null;paint();
    const current=generation;
    startSearch(role,{excludeOthers},({error,result})=>{
      if (current!==generation || selectedRoleId!==role.id) return;
      calculating=false;
      if (error) actionMessage=error;
      else {proposal=result;actionMessage=proposal.complete?`已比较 ${proposal.schemes_evaluated} 种驱动组合，强制满足套装四种驱动；优先最大化盘面被动对应型号数量，再比较词条评分。`:'已找到满足套装四种驱动的可用方案，但搜索达到限制，尚未证明盘面被动数量和评分最优。';}
      paint();
    });
  }

  async function perform(action, role) {
    if(actionBusy)return;
    const current=generation, targetAccount=account, targetRole=role.id;
    actionBusy=true;actionMessage='';paint();
    try{
      if(current!==generation||selectedRoleId!==targetRole)throw Error('账号或角色已切换，请重试');
      if(action==='save'){
        if(!proposal)throw Error('请先计算方案');
        const validIds=new Set(snapshot.items.map(item=>item.id));
        if(!validIds.has(proposal.core)||proposal.modules.some(row=>!validIds.has(row.id)))throw Error('方案中的装备已不在当前快照，请重新计算');
        const saved={...proposal,valid:true,saved_at:new Date().toLocaleString('zh-CN'),source_id:selectedSource,source_saved_at:snapshot.saved_at,
          saved_snapshot:freezePlanItems(proposal,snapshot)};
        if(current===generation){snapshot.saved_plans||={};snapshot.saved_plans[role.id]=saved;savePlans();actionMessage='方案已保存在本机，可在游戏配装中逐步装配。';}
      }else if(action==='equip'){
        const saved=snapshot?.saved_plans?.[role.id];
        if(!saved?.valid)throw Error('此角色没有有效的已保存方案');
        const tape=snapshot.items.find(item=>item.id===saved.core);
        const modules=saved.modules.map(row=>({...row,item:snapshot.items.find(item=>item.id===row.id)}));
        if(!tape||modules.some(row=>!row.item))throw Error('当前历史快照中缺少方案装备，请重新计算并保存');
        const shapes=modules.map(row=>driveCatalog(row.item)?.name||sourceShape(row.item.shape)||'形状待核对');
        operationPreview={operation:'assembly',total:modules.length+1,role_id:role.id,core:saved.core,
          modules:saved.modules,items:[{label:'空幕',name:tape.name},...modules.map((row,index)=>({label:'驱动',name:row.item.name,shape:shapes[index]}))]};
      }else if(action==='delete'){
        if(!snapshot?.saved_plans?.[role.id])throw Error('该角色没有已保存方案，请刷新快照');
        if(current===generation&&selectedRoleId===targetRole){delete snapshot.saved_plans[role.id];savePlans();proposal=null;operationPreview=null;globalNotice=`${role.name} 的已保存方案已删除`;}
      }else if(action==='execute'){
        if(!operationPreview||!snapshot?.ready||!selectedSource)throw Error('请重新生成游戏装配预览');
        const modules=operationPreview.modules.map(row=>({id:row.id,row:row.row,column:row.column,
          shape_id:solverShapeId(snapshot.items.find(item=>item.id===row.id))}));
        job=await request('/inventory/ui-assembly/start',{account:targetAccount,source:selectedSource,role_id:role.id,
          role_name:role.name,role_alias:localStorage.getItem(`keke-role-alias:${role.id}`)||'',board:role.native.board,
          core:operationPreview.core,modules,source_saved_at:snapshot.saved_at},inventoryToken);
        operationPreview=null;pollOperation(targetAccount,selectedSource);
      }else if(action==='cancel'){
        job=await request('/inventory/ui-assembly/cancel',{},inventoryToken);
        pollOperation(targetAccount,selectedSource);
      }
    }catch(error){actionMessage=error.message;}
    finally{actionBusy=false;paint();}
  }

  async function pollOperation(targetAccount,targetSource,failures=0) {
    clearTimeout(pollTimer);const currentPoll=++pollGeneration;
    try{
      const current=await request('/inventory/ui-assembly/status');
      if(currentPoll!==pollGeneration)return;
      if(!current||current.account!==targetAccount||current.source!==targetSource)throw Error('操作状态已变化，请刷新后核对');
      job=current;paint();
      if(current.running)pollTimer=setTimeout(()=>pollOperation(targetAccount,targetSource),800);
    }catch(error){
      if(currentPoll!==pollGeneration)return;
      job={...job,account:targetAccount,source:targetSource,running:true,unknown:true,message:'状态查询暂不可用：'+error.message};paint();
      if(failures<4)pollTimer=setTimeout(()=>pollOperation(targetAccount,targetSource,failures+1),Math.min(1000*2**failures,5000));
    }
  }


  function paint(searchOnly = false) {
    const panel = root(); if (!panel) return;
    panel.classList.add("rb-workspace");
    const term = nameKey(query);
    const allRoles=roles(), visible=tab==='game'?allRoles.filter(role=>Object.prototype.hasOwnProperty.call(snapshot?.saved_plans||{},role.id)):allRoles;
    const filtered=visible.filter(role=>nameKey(role.name).includes(term)||nameKey(role.id).includes(term));
    if(!filtered.some(role=>role.id===selectedRoleId)&&!(loading&&selectedRoleId)){clearCalculation();selectedRoleId=filtered[0]?.id||'';}
    const selected=filtered.find(role=>role.id===selectedRoleId);
    const accountOptions=accountProfiles.map(profile=>`<option value="${esc(profile.account)}" ${profile.account===account?'selected':''}>${profile.uid?`UID ${esc(profile.uid)}`:'未绑定 UID'} · ${esc(profile.note||profile.account)}</option>`).join('');
    const sourceOptionsMarkup=sourceOptions.map(source=>`<option value="${esc(source.id)}" ${source.id===selectedSource?'selected':''}>${esc(source.id==='native'?'DLL 离线快照':source.mode||source.label||'OCR')} · ${esc(source.saved_at||'时间未记录')} · ${esc(source.count||0)} 件${source.complete?' · 完整':' · 部分数据'}</option>`).join('');
    const header = `<header class="rb-header"><h1 id="userRoleBuildTitle">配装</h1><nav class="user-role-build-tabs rb-tabs" aria-label="角色配装功能"><button type="button" data-role-build-tab="calculate" ${actionBusy||job?.running?'disabled':''} aria-pressed="${tab==='calculate'}">计算配装</button><button type="button" data-role-build-tab="game" ${loading||actionBusy||job?.running?'disabled':''} aria-pressed="${tab==='game'}">游戏配装</button></nav><div class="rb-account"><span class="rb-status-dot${snapshot?.ready?' is-ready':''}"></span>${esc(snapshot?.account_uid?`UID ${snapshot.account_uid}`:'UID 可选')}<small>离线快照计算</small></div></header>`+
      `${tab==='calculate'?`<div class="rb-data-selectors"><label><span>账号 / UID（可选）</span><select data-account-select aria-label="选择账号 UID" ${loading?'disabled':''}>${accountOptions||`<option value="${esc(account)}">${esc(account||'默认账号')}</option>`}</select><small>可选已读取账号；UID 不会作为计算必填条件。</small></label><label><span>读取时间</span><select data-source-select aria-label="选择历史装备快照" ${loading||!sourceOptions.length?'disabled':''}>${sourceOptionsMarkup||'<option value="">该账号暂无已保存装备数据</option>'}</select><small>每个时间点独立保存方案。</small></label></div>`:''}`+
      `<div class="rb-toolbar"><label class="rb-search"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" data-role-search aria-label="搜索角色" placeholder="搜索角色" value="${esc(query)}"></label><button class="rb-button" type="button" data-role-refresh ${loading?'disabled':''}>${loading?'载入中…':tab==='game'?'刷新方案':'刷新快照'}</button>${tab==='calculate'?'<button class="rb-button rb-button-primary" type="button" data-go-read>读取数据</button>':''}</div>`;
    const content = `${globalNotice?`<p class="rb-action-notice rb-global-notice" role="status">${esc(globalNotice)}</p>`:''}${tab==='calculate'&&snapshot?.ready&&!snapshot.complete?'<p class="rb-action-notice" role="status">当前快照数据不完整，计算结果仅基于已保存的装备。</p>':''}`+
      `<div class="rb-roster-heading"><span>${tab==='game'?'已保存方案':'角色列表'} <b>${visible.length}</b></span><small>${tab==='game'?'仅显示当前数据批次中保存过方案的角色':'图鉴全部角色（不含塔吉多）'}</small></div><div class="rb-roster" aria-label="${tab==='game'?'已保存方案的角色':'角色列表'}">${filtered.map(role=>{const saved=snapshot?.saved_plans?.[role.id];const result=assessment(role,tab==='game'?(saved?.valid?saved:null):(role.id===selectedRoleId?proposal:null)).overall;return `<button type="button" class="rb-role-card" data-cassette-score-role="${esc(role.id)}" aria-pressed="${role.id===selectedRoleId}">${avatar(role)}<span><b>${esc(role.name)}</b><small>${tab==='game'&&!saved?.valid?'方案需重新计算':result?'总分 '+score(result.total)+' · '+result.grade:role.cassette?'待评分':'推荐待配置'}</small></span><i aria-hidden="true"></i></button>`;}).join('')||`<div class="rb-empty">${loading?'正在载入角色数据…':tab==='game'?(visible.length?'没有匹配的已保存方案':'此账号与读取时间暂无已保存方案。请先在计算配装中保存。'):allRoles.length?'没有匹配的角色':'图鉴中暂无可配装角色。'}</div>`}</div>${selected?details(selected,{tab,proposal,actions,loading,actionBusy,job}):''}`+
      `<footer class="rb-source">${tab==='game'?'仅展示本机已保存方案及保存时的装备资料':snapshot?.ready?`所选读取时间 · ${esc(snapshot.saved_at||'时间未记录')} · ${esc(snapshot.equipment_count??snapshot.items?.length??0)} 件装备 · ${snapshot.complete?'识别完整':'识别不完整'}`:esc(message||'选择账号与读取时间后载入已保存的装备快照。')}</footer>`;
    present(panel,header,content,{
      selected, searchOnly, switchTab, calculate,
      search(value) { query=value; paint(true); },
      select(id) { clearCalculation();globalNotice='';selectedRoleId=id;paint(); },
      exclude(checked) { excludeOthers=checked; clearCalculation();paint(); },
      stop() { clearCalculation(); actionMessage='计算已停止'; paint(); },
      dismiss() { operationPreview=null;paint(); }
    });
    panel.querySelector('[data-role-alias]')?.addEventListener('change',event=>localStorage.setItem(`keke-role-alias:${selectedRoleId}`,event.target.value.trim()));
    if (searchOnly) return;
    panel.querySelector('[data-account-select]')?.addEventListener('change',event=>load(event.target.value,''));
    panel.querySelector('[data-source-select]')?.addEventListener('change',event=>load(account,event.target.value));
    panel.querySelector('[data-role-refresh]')?.addEventListener('click',()=>{if(tab==='game'){refreshSavedView();paint();}else load(account,selectedSource);});
    panel.querySelector('[data-go-read]')?.addEventListener('click',()=>window.showUserRoute?.('vision'));
  }

  async function load(targetAccount=account,targetSource=selectedSource) {
    clearCalculation();const current=++generation;loading=true;snapshot=null;message='';globalNotice='';paint();
    try {
      const status=await request('/inventory/status');
      if(current!==generation)return;
      inventoryToken=status.token||'';
      accountProfiles=Array.isArray(status.account_profiles)?status.account_profiles:[];
      const preferred=status.config?.account||status.account_profiles?.[0]?.account||'默认账号';
      account=accountProfiles.some(profile=>profile.account===targetAccount)?targetAccount:(accountProfiles.some(profile=>profile.account===preferred)?preferred:targetAccount||preferred);
      const index=await request(`/inventory/snapshot?account=${encodeURIComponent(account)}&source=none`);
      if(current!==generation)return;
      sourceOptions=(index.sources||[]).filter(source=>source.id==='native'||String(source.id||'').startsWith('ocr:'));
      const selected=sourceOptions.find(source=>source.id===targetSource)||sourceOptions.find(source=>source.complete)||sourceOptions[0];
      selectedSource=selected?.id||'';
      if(!selected){snapshot={ready:false,complete:false,account,account_uid:accountProfiles.find(profile=>profile.account===account)?.uid||null,
        source_id:'',saved_at:null,equipment_count:0,items:[],characters:[],saved_plans:{}};
        message=sourceOptions.length?'请选择一个历史装备快照':'该账号暂无已保存装备数据，请先读取 DLL 数据或进行截图扫描。';
      }else{
        const data=await request(`/inventory/snapshot?account=${encodeURIComponent(account)}&source=${encodeURIComponent(selectedSource)}`);
        if(current!==generation)return;
        const equipment=data.inventory?.equipment||{};
        const rawRecords=Array.isArray(equipment.records)?equipment.records:[];
        const candidates=rawRecords.filter(record=>record&&(record.category==='drive'||record.category==='tape'));
        const invalid=candidates.filter(record=>record.usable_for_calculation===false);
        const repaired=candidates.reduce((sum,record)=>sum+(record.stat_validation?.corrections?.length||0),0);
        const items=candidates.filter(record=>record.usable_for_calculation!==false).map(normalizeItem).filter(item=>item.id);
        if(invalid.length)globalNotice=`${invalid.length} 件装备的属性未通过图鉴核对，暂不参与计算。请在背包中核对原图并修正，或重新识别。`;
        else if(repaired)globalNotice=`已按属性图鉴修正 ${repaired} 处可确认的小数点遗漏；原图、识别原文和修正依据保留在背包数据中。`;
        const characters=data.inventory?.characters?.records||[];
        // One roster read per load: index roles and characters instead of
        // re-walking the library for every item. The id/name match order is
        // preserved by comparing the two first-match positions per item.
        const roleList=roles();
        const roleIndexById=new Map(),roleIndexByKey=new Map(),characterIndex=new Map();
        roleList.forEach((role,index)=>{
          if(!roleIndexById.has(role.id))roleIndexById.set(role.id,index);
          const key=nameKey(role.name);
          if(!roleIndexByKey.has(key))roleIndexByKey.set(key,index);
        });
        characters.forEach(row=>{const key=String(row?.character_id);if(!characterIndex.has(key))characterIndex.set(key,row);});
        for(const item of items){
          if(item.owner!=null){
            const character=characterIndex.get(String(item.owner));
            const idIndex=roleIndexById.get(String(item.owner));
            const nameIndex=character?.name?roleIndexByKey.get(nameKey(character.name)):undefined;
            const index=[idIndex,nameIndex].reduce((low,value)=>value===undefined?low:Math.min(low,value),Infinity);
            const role=index===Infinity?undefined:roleList[index];
            // Unknown owners still count as other characters for exclusion.
            if(role)item.owner=role.id;
          }
        }
        const profile=accountProfiles.find(row=>row.account===account);
        const complete=selected.complete===true&&equipment.coverage?.collection_complete===true&&!invalid.length;
        snapshot={ready:true,complete,account,account_uid:data.ocr_batch?.account_uid||data.account_uid||profile?.uid||null,source_id:selectedSource,
          saved_at:equipment.saved_at||selected.saved_at,equipment_count:rawRecords.length,items,characters:roleList.map(role=>({character_id:role.id,name:role.name,board:role.native.board})),
          saved_plans:loadPlans(account,selectedSource,equipment.saved_at||selected.saved_at),coverage:equipment.coverage||{}};
        const validIds=new Set(items.map(item=>item.id));
        for(const plan of Object.values(snapshot.saved_plans)){
          if(!validIds.has(plan.core)||!Array.isArray(plan.modules)||plan.modules.some(row=>!validIds.has(row.id))){
            plan.valid=false;plan.reason='方案装备缺失或属性未通过图鉴核对，请修正数据后重新计算';
          }
        }
        if(!items.length)message='该快照没有可用于计算的空幕或驱动。';
      }
    }catch(error){if(current!==generation)return;snapshot={ready:false,complete:false,account,items:[],characters:[],saved_plans:{}};message=error.message;}
    if(current===generation){loading=false;paint();}
  }

  window.addEventListener?.('keke-account-deleted',event=>{
    if(event.detail?.account!==account)return;
    clearCalculation();++generation;snapshot=null;account='';selectedSource='';sourceOptions=[];selectedRoleId='';operationPreview=null;globalNotice='账号数据已删除';
    if(!root()?.hidden)load();
  });
  window.addEventListener?.('keke-source-deleted',event=>{
    if(event.detail?.account===account&&event.detail?.source===selectedSource&&!root()?.hidden){selectedSource='';load(account,'');}
  });
  window.addEventListener?.('keke-inventory-synced',()=>{if(!root()?.hidden){if(tab==='game'){refreshSavedView();paint();}else load(account,selectedSource);}});
  return {
    renderPreview(example) {
      if (!document.body.classList.contains('guide-demo')) return;
      ({tab, snapshot, proposal, operationPreview, job, selectedRoleId, calculating, actionMessage} = example);
      account = snapshot.account;
      accountProfiles = example.profiles;
      sourceOptions = example.sources;
      selectedSource = example.source;
      paint();
    },
    render() { query='';tab='calculate';load(account,selectedSource); },
    refresh() { load(account,selectedSource); }
  };
})();
