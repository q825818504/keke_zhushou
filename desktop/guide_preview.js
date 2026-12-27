// This module runs only inside the inert, network-restricted tutorial frame.
// Reuse the application renderers. Never dispatch a real click, open a picker,
// load a player profile or start an inventory/assembly worker for a lesson.
(() => {
  const $demo = selector => document.querySelector(selector);
  const open = selector => {
    const details = $demo(selector);
    if (details) details.open = true;
  };
  const profiles = [
    { account:'demo', uid:'10000001', note:'主号', display_name:'主号 · UID 10000001' },
    { account:'second', uid:'10000002', note:'小号', display_name:'小号 · UID 10000002' },
    { account:'old', note:'旧资料', display_name:'旧资料 · 未绑定 UID' }
  ];
  const primary = profiles[0];
  const savedAt = '2026-12-22T18:30:00';
  const sources = [
    {id:'native', label:'原生装备库存', count:6, complete:true, saved_at:savedAt},
    {id:'ocr:sample', label:'OCR · 截图导入', count:1, mode:'offline', complete:false, saved_at:'2026-12-22T19:00:00'}
  ];
  const status = {
    account_profiles:profiles, config:{account:primary.account}, live_uid_check_available:true,
    job:{}, vision_job:{}, native_risk:{acknowledged:true,enabled:true}
  };
  const subStats = [
    {name:'暴击率', value:0.03, is_percent:true}, {name:'暴击伤害', value:0.06, is_percent:true},
    {name:'攻击力百分比', value:0.045, is_percent:true}, {name:'生命值', value:160}
  ];
  const sampleRecord = {category:'tape', name:'失落光芒', level:8, instance_id:'demo-01', image:'00001.png'};
  const batch = {
    id:'sample', mode:'offline', account:primary.account, account_uid:primary.uid,
    saved_at:sources[1].saved_at, storage:{images_directory:'示例批次 / images'},
    records:[sampleRecord], images:[
      {file:'00001.png', lines:['失落光芒','强化 +8','暴击率']},
      {file:'00002.png', error:'未识别到完整装备详情'}
    ]
  };

  function team(scene) {
    const names = Object.keys(characterData);
    const leads = names.filter(userTeamCanPin);
    userTeamTeamCount = scene === 'pairs' || scene === 'missing' ? 2 : scene === 'count' ? 3 : 1;
    userTeamOwnedNames = new Set(scene === 'empty' ? [] : scene === 'missing' ? names.slice(0,5) : names);
    userTeamPinnedCoreNames = scene === 'reserved' ? leads.slice(0,2) : [];
    userTeamInvestmentByCharacterId = {};
    userTeamExpandedInvestmentNames = new Set();
    userTeamSelectedCandidateIndex = 0;
    userTeamGenerated = ['pairs','missing','single'].includes(scene);
    if (scene === 'invest' && leads.length) {
      const lead = leads.includes('真红') ? '真红' : leads[0];
      userTeamExpandedInvestmentNames.add(lead);
      userTeamInvestmentByCharacterId[characterData[lead].id] = {resonance:2, hasSignatureArc:true};
    }
    renderUserTeamRoute();
    $demo('[data-user-team-resonance]')?.closest('.user-team-roster-card')?.classList.add('guide-example-core');
    if (scene === 'pairs') open('.user-team-counts');
  }

  function character(tab) {
    userActiveTab = tab.startsWith('skills')?'skills':tab;
    userTargetLevel = 60;
    renderUserExperience(activeKnowledge);
    if (tab === 'skills' || tab === 'skills-2') {
      const level=$demo('[data-user-skill-level]');
      level?.closest('details')?.setAttribute('open','');
      if (level && tab==='skills-2') {
        level.value='2';
        level.dispatchEvent(new Event('change',{bubbles:true}));
      }
    }
  }

  function vision(scene) {
    const scanning = scene === 'scanning', reading = scene === 'reading', failed = scene === 'failed';
    const method = {scanning:'mouse',mouse:'mouse',gamepad:'gamepad',new:'new',
      offline:'offline',files:'offline',evidence:'offline',retry:'offline',history:'offline'}[scene] || 'native';
    const directory = 'D:\\示例游戏\\Win64';
    const native = {...status, job:{account:primary.account}};
    if (reading || failed) {
      native.job = {account:primary.account, running:reading, elapsed_seconds:reading?32:96,
        message:reading?'正在读取物品材料…':'已保存 4 类，材料读取失败，保留上次记录。',
        outcome:failed?'partial':null,
        domains:{equipment:{state:'saved'}, characters:{state:'saved'},
          ...(failed?{items:{state:'error',error:'材料尚未就绪，请稍后再试。'},team:{state:'saved'},environment:{state:'saved'}}:{})}};
    }
    if (['check','deploy','ready','removal'].includes(scene)) {
      const installed = scene === 'ready' || scene === 'removal';
      const running = scene === 'ready';
      native.components = {
        game_directory:directory, bundle_ready:true, deployment_ready:installed,
        files:[{file:'d3d12.dll', state:installed?'current':'missing'}],
        host:{state:installed?'current':'missing',managed:installed},
        runtime_libraries:[{file:'VC++ x64',state:'ok',source:'system'}],
        message:running?'组件版本匹配，已进入游戏。':installed?'游戏已退出，可移除助手部署的组件。':'运行库检查通过，游戏已退出。',
        game_running:running, game_path_matches_process:running, endpoint_present:running
      };
    }
    const evidence = ['evidence','retry','history'].includes(scene);
    KekeVision.renderPreview({
      account:primary.account, mode:method, nativeStatus:native, riskEnabled:['deploy','ready','reading','failed'].includes(scene),
      uidDraft:primary.uid, countDraft:['mouse','gamepad'].includes(method)?'68':'',
      directoryDraft:scene==='native'?'':directory, directoryChoices:scene==='directory'?[directory,'E:\\示例游戏\\Win64']:[],
      status:{job:{running:scanning,capture_running:scanning,processed:scanning?12:evidence?2:0,total:scanning?68:evidence?2:0,
        message:scanning?'采集中，已识别 12 张':evidence?'识别 1 件，失败 1 张':'等待开始'}},
      batch:evidence?batch:null, history:evidence?[batch]:[]
    });
    if (scene === 'files') $demo('#readFileCount').textContent='已选择 2 张图片';
    if (scene === 'history') open('#userVisionRoute details.inventory-browser');
    if (scene === 'evidence') {
      open('#userVisionRoute .inventory-metadata');
      open('#userVisionRoute .inventory-record');
      const text=$demo('#userVisionRoute .inventory-record pre');
      if (text) text.textContent=JSON.stringify({lines:batch.images[0].lines});
    }
    if (scene === 'failed') open('#nativeReadFailures');
    if (scene === 'check') open('#componentFileAudit');
  }

  function snapshot(records,ocr=false) {
    const domain = (rows,fromImages=false) => ({records:rows, source:{adapter:fromImages?'ocr-scan-v1':'nte-native-v1'},
      saved_at:sources[fromImages?1:0].saved_at,coverage:{collection_complete:!fromImages, scope:fromImages?'截图中的装备':'当前列表'}});
    return {sources, account:primary.account,selected_source:ocr?'ocr:sample':'native',
      inventory:{equipment:domain(records,ocr),characters:domain([{name:'真红',level:60}]),
        items:domain([{name:'示例材料',count:12}]),team:domain([{name:'真红',slot:1}]),environment:domain([{name:'示例场景'}])}};
  }

  function inventory(scene) {
    const ocr = ['ocr','correct','edited','corrected','remove'].includes(scene);
    const record=scene==='corrected'?{...sampleRecord,level:18}:sampleRecord;
    const view = snapshot(ocr?[{...record,instance_id:'ocr:sample:demo-01'}]:equipmentRows,ocr);
    const unbound=scene==='unbound';
    KekeInventory.renderPreview({status,snapshot:unbound?{inventory:{},sources:[]}:view,ocrBatch:ocr?{...batch,records:[record]}:null,
      viewedAccount:unbound?'old':primary.account,selectedSource:ocr?view.selected_source:'auto',
      deletePending:scene==='remove'?view.selected_source:null});
    if (scene==='correct' || scene==='edited') open('#userInventoryRoute .inventory-record');
    if (scene==='edited') {
      const editor=$demo('[data-inventory-editor]'), label=editor.closest('label');
      editor.value=JSON.stringify({...sampleRecord,level:18},null,2);
      const group=document.createElement('div');
      group.className='guide-edit';
      label.before(group);
      group.append(label,$demo('[data-inventory="correct"]'));
    }
    if (scene==='other') open('#userInventoryRoute .inventory-other-data');
  }

  const equipmentRows = ['失落光芒','森林萤火之心','失落光芒','影之信条','Ⅱ型驱动','Ⅲ型驱动'].map((name,i)=>({
    instance_id:'demo-'+i, category:i<4?'tape':'drive',name,rarity:i===1?'purple':'gold',level:20-i,
    is_equipped:i===1,is_locked:i===2,is_discarded:i===3,
    shape:i<4?undefined:i===4?'H_2':'H_3',
    main_attributes:[{name:'攻击力',value:0.18,is_percent:true}],sub_attributes:i===1?subStats.slice(1):subStats
  }));

  function management(scene) {
    const selection = {select:['demo-0','demo-2'],locked:['demo-2'],discard:['demo-3'],matched:['demo-0','demo-2','demo-3']}[scene] || [];
    const both=['double','matched','pick-count'].includes(scene);
    KekeInventoryManagement.renderPreview({account:primary.account,status,snapshot:snapshot(equipmentRows),
      category:scene==='drive'?'drive':'tape',selection,showFilters:['filters','double','pick-subs','pick-count'].includes(scene),
      filters:both?{subs:['暴击率','暴击伤害'],counts:scene==='pick-count'?[]:['2']}:
        scene==='filters'?{quality:['gold','purple'],state:['locked']}:{}});
    if (['double','pick-subs','pick-count'].includes(scene)) {
      // Group only the two relevant labels so the highlight survives wrapping.
      const pair=document.createElement('span');
      pair.className='guide-critical-stats';
      const selected=[...document.querySelectorAll('.bm-filter-body label:has([data-filter="subs"]:is([value="暴击率"],[value="暴击伤害"]))')];
      selected[0]?.before(pair);
      pair.append(...selected);
    }
  }

  // Construct one plausible inventory from the same terminal drawing used by
  // the encyclopedia. The real scoring functions supply all displayed scores.
  function makeLoadout() {
    const roles=Object.entries(characterData).filter(([,role])=>role.knowledge?.recommended?.cassette?.id &&
      TerminalPuzzle.terminalOf(role.knowledge)?.layout?.active_slots?.length);
    const [name,role]=roles.find(([,r])=>r.id==='zhenhong') || roles[0];
    const knowledge=role.knowledge;
    const slots=TerminalPuzzle.terminalOf(knowledge).layout.active_slots;
    const offset = slots.some(s=>s.row>5||s.column>5);
    const r0=offset ? Math.min(...slots.map(s=>s.row))-1 : 0;
    const c0=offset ? Math.min(...slots.map(s=>s.column))-1 : 0;
    const board=slots.map(s=>[s.row-r0,s.column-c0]);
    const characters=[{character_id:role.id,name,board},...roles.filter(([,r])=>r.id!==role.id)
      .slice(0,4).map(([other,r])=>({character_id:r.id,name:other}))];
    const cassette=knowledge.recommended.cassette;
    const tape={category:'tape',id:'tape',label:'空幕',name:cassette.name,cassette_id:cassette.id,
      level:20,rarity:'gold', owner:role.id,main_stats:[{name:'暴击伤害',value:0.32,is_percent:true}],sub_stats:subStats.slice(1)};
    const drives=(TerminalPuzzle.resolve(knowledge)?.pieces || []).map((piece,index)=>{
      const shape=TerminalPuzzle.byId.get(piece.shape_id);
      const catalog=driverBlockKnowledge.items.find(item=>item.id===piece.shape_id);
      const placement={row:piece.row-r0,column:piece.column-c0};
      return {id:piece.id,label:'驱动 '+(index+1),category:'drive',level:20,rarity:'gold',name:shape.label,cells:shape.cells,
        shape:catalog?.source_data?.type_geometry,owner:index<3?role.id:null,placement,
        main_stats:(catalog?.qualities?.gold?.main_stats||[]).map(stat=>({name:stat.name,value:stat.values?.at(-1)})),
        sub_stats:subStats.slice(0,index%2?3:4)};
    });
    const items=[tape,...drives];
    const plan={core:tape.id,modules:drives.map(item=>({id:item.id,...item.placement})),exclude_others:true,
      complete:false,valid:true,saved_at:savedAt};
    return {characters,items,plan,id:role.id};
  }
  let loadout;
  function roleBuild(route,scene) {
    loadout ||= makeLoadout();
    const {characters,items,plan,id}=loadout;
    const standard=route==='role-build',ultra=route==='role-build-ultra';
    const tab=['saved','running','preview','unknown'].includes(scene)?'game':
      ultra && scene!=='result'?'priorities':'calculate';
    const settings={main:{'暴击率':5}, sub:scene==='main-only'?{}:{'暴击伤害':5}};
    const selectedItems=items.map(item=>({name:item.name,label:item.label,action:'equip',character_name:characters[0].name}));
    const example={
      tab,selectedRoleId:id,profiles,sources:sources.map(source=>({...source,count:items.length})),source:standard?'ocr:sample':'native',
      snapshot:{ready:true,account:primary.account,account_uid:primary.uid,saved_at:sources[standard?1:0].saved_at,characters,items,
        complete:!standard,saved_plans:tab==='game'?{[id]:plan}:{},
        previewLocks:scene==='locked'?[id]:[],
        ultra:{roles:['saved-priority','ready-priority','result'].includes(scene)?{[id]:settings}:{}}},
      draft:['draft','main-only','both'].includes(scene)?settings:null,
      proposal:['result','score'].includes(scene)?plan:null,calculating:scene==='computing',
      actionMessage:scene==='missing'?'缺少激活四件套所需的驱动形状，请核对背包。':'',
      operationPreview:scene==='preview'?{operation:'assembly',execution_mode:'one_key',items:selectedItems,
        total:selectedItems.length,transfers:0}:null,
      job:scene==='running'?{running:true,message:'正在核对角色与装备画面…'}:
        scene==='unknown'?{running:true,unknown:true,batch_active:true,total:items.length,message:'执行状态待确认'}:null
    };
    if (standard) KekeRoleBuildStandard.renderPreview(example);
    else KekeRoleBuild.renderPreview(ultra?'ultra':'plus',example);
    if (scene==='pick-main' || scene==='main-only') {
      const attribute=scene==='pick-main'?'[data-kind="main"][data-affix="暴击率"]':'[data-kind="sub"][data-affix="暴击伤害"]';
      $demo(attribute+'[value="5"]')?.closest('label')?.classList.add('guide-weight');
    }
    if (scene==='score') open('#userRoleBuildRoute .rb-scoring-help');
  }

  function tools(scene) {
    team('empty');
    if (scene==='nav') return;
    const panel=document.createElement('dialog');
    panel.id='diagnosticsDialog';
    panel.open=true;
    panel.innerHTML='<h2>诊断日志</h2><p>查看近期功能错误和 Windows 记录的崩溃。导出包包含日志、已选目录的组件校验结果及运行库版本，不含背包数据、截图或崩溃转储。</p>'+
      '<div class="diagnostics-actions"><button data-action="refresh">刷新记录</button><button data-action="export">导出诊断包</button><button data-action="close">关闭</button></div><p role="status"></p><pre></pre>';
    if (scene==='exported') panel.querySelector('[role=status]').textContent='已导出至示例目录 / 诊断包.zip';
    panel.querySelector('pre').textContent='系统崩溃记录（本地时间）\n近期未发现系统确认的崩溃\n\n功能日志\n'+
      (scene==='logs'?'暂无记录':'18:30  截图识别 · 示例图片缺少装备详情');
    document.body.append(panel);
  }

  let activeExample;
  window.showGuideExample = (route, scene) => {
    const key = route + '/' + scene;
    if (activeExample===key) return;
    activeExample=null;
    $demo('.bm-filter-dialog')?.remove();
    $demo('#diagnosticsDialog')?.remove();
    activateUserPanel(route === 'tools' ? 'team' : route);
    switch (route) {
      case 'tools': tools(scene); break;
      case 'team': team(scene); break;
      case 'characters': character(scene); break;
      case 'arc-drives':
        userArcDriveLevel=40;
        userArcDriveRank=scene==='rank'?2:1;
        renderUserArcDriveRoute();
        break;
      case 'cassettes':
        userSkyCurtainQuality=scene==='purple'?'purple':'gold';
        userSelectedSkyCurtainId=activeKnowledge?.recommended?.cassette?.id || userSelectedSkyCurtainId;
        renderUserSkyCurtainRoute();
        break;
      case 'drive-blocks':
        userDriverBlockModelFilter='Ⅱ型';
        userSelectedDriverBlockLevel=scene==='zero'?0:10;
        renderUserDriverBlockRoute();
        break;
      case 'vision': vision(scene); break;
      case 'inventory': inventory(scene); break;
      case 'inventory-management': management(scene); break;
      case 'role-build':
      case 'role-build-plus':
      case 'role-build-ultra': roleBuild(route,scene); break;
    }
    $demo('.main-content').scrollTop=0;
    $demo('[aria-current="page"]')?.scrollIntoView({block:'nearest',behavior:'instant'});
    activeExample=key;
  };
})();
