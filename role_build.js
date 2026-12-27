/* Owned roster and equipment come exclusively from the selected account's native snapshot. */
window.KekeRoleBuild = (() => {
  let ultra = false, priorityNotice = '';
  const priorities = window.KekeUltraPriorities;
  const drafts = new Map();
  const draftKey = id => `${snapshot.account_uid}:${id}`;
  let tab = "calculate", snapshot = null, account = "", accountProfiles = [], message = "", generation = 0, selectedRoleId = "", query = "", loading = false;
  let calculating = false, proposal = null, excludeOthers = true, actionBusy = false, actionMessage = '', operationPreview = null, job = null;
  let pollTimer=null, pollGeneration=0, globalNotice='', nativeReadBusy=false;
  const root = () => document.querySelector(ultra ? "#userRoleBuildUltraRoute" : "#userRoleBuildPlusRoute");
  const accountKey = () => snapshot?.account_uid || account;
  const {esc, nameKey, score, request, hasPriorities, avatar} = window.KekeRoleView;
  const {assessment, details, actionPanel, present, startSearch, stopSearch} = window.KekeRoleView.create({
    snapshot:()=>snapshot, shapeId:item=>window.NativeAssemblyPlanner?.shapeOf(item)?.id,
    boardLabel:()=>tab==='game'?'方案驱动盘面':'驱动盘面', ultra:()=>ultra, formatTime:formatLocalTime, perform
  });
  function formatLocalTime(value) {
    if(!value)return '时间未记录';
    const date=new Date(value);
    return Number.isFinite(date.getTime())?date.toLocaleString('zh-CN',{hour12:false}):String(value);
  }
  const locksKey=()=>`keke-plus-role-locks:${encodeURIComponent(accountKey())}`;
  function roleLocks(){
    if(snapshot?.previewLocks && document.body.classList.contains('guide-demo'))return new Set(snapshot.previewLocks);
    try{const value=JSON.parse(localStorage.getItem(locksKey())||'[]');return new Set(Array.isArray(value)?value.map(String):[]);}catch{return new Set();}
  }
  function toggleRoleLock(role){
    try{
      const locks=roleLocks();if(locks.has(role.id))locks.delete(role.id);else locks.add(role.id);
      localStorage.setItem(locksKey(),JSON.stringify([...locks]));clearCalculation();
      actionMessage=locks.has(role.id)?`已锁定 ${role.name} 当前装备，其他角色计算时不会使用这些装备。`:`已解除 ${role.name} 的装备保护。`;paint();
    }catch{actionMessage='角色锁保存失败，请检查本机存储后重试。';paint();}
  }
  function unlockAllRoles(){
    if(!snapshot?.account_uid)return;
    try{
      localStorage.removeItem(locksKey());clearCalculation();
      actionMessage='已解除当前 UID 的全部角色装备保护。';paint();
    }catch{actionMessage='解锁失败，请检查本机存储后重试。';paint();}
  }
  const lockIcon=()=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg>';
  function lockButton(role,disabled){
    const locked=roleLocks().has(role.id);
    return `<button type="button" class="rb-lock-toggle${locked?' is-locked':''}" data-role-lock aria-pressed="${locked}" aria-label="${locked?'解锁':'锁定'}${esc(role.name)}的当前配装" title="${locked?'已锁定：其他角色计算时不会使用其装备':'锁定当前角色已装备的空幕与驱动'}" ${disabled?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg></button>`;
  }
  function roles() {
    if (!snapshot?.ready || !Array.isArray(snapshot.characters)) return [];
    const library = typeof characterData === "undefined" ? [] : Object.entries(characterData);
    const seen = new Set();
    return snapshot.characters.filter(row => {
      const id = String(row.character_id ?? "");
      if (!id || seen.has(id)) return false;
      seen.add(id); return true;
    }).map(row => {
      const match = library.find(([name, data]) => (data.knowledge?.assets?.some(asset => asset.type === 'character_icon' && String(asset.source_url || '').includes('/Appearance/' + row.character_id + '/')) || String(data.id) === String(row.character_id)) || nameKey(name) === nameKey(row.name));
      const id = String(row.character_id), guide = match?.[1]?.knowledge?.recommended?.cassette;
      // All scores (including the worker and saved layouts) use this role-local cassette.
      const cassette = ultra ? priorities.cassette(guide, snapshot.ultra?.roles?.[id]) : guide;
      const draft = ultra && drafts.get(draftKey(id));
      return { id, name: row.name || match?.[0] || `角色 ${id}`, data: match?.[1], native: row, cassette, draft };
    });
  }

  function clearCalculation() {
    stopSearch(); calculating=false; proposal=null; operationPreview=null;
  }

  function actions(role) {
    const disabled=loading||calculating||actionBusy||job?.running;
    const preview=operationPreview;
    const batchPreview=preview?.execution_mode==='one_key';
    const operationStatus=job?`<div class="rb-operation-status" role="status">${esc(job.message)} · ${esc(job.completed||0)} / ${esc(job.total||0)}${job.running?(job.batch_active?'<span class="rb-muted">批量指令已提交，完成核验前无法中断</span>':'<button type="button" class="rb-button" data-build-cancel>停止操作</button>'):''}${job.unknown?'<button type="button" class="rb-button" data-build-status>重新查询状态</button>':''}</div>`:'';
    return actionPanel(role,{tab,disabled,calculating,excludeOthers,proposal,operationStatus,actionMessage,
      lock:tab==='calculate'?lockButton(role,disabled):'', extra:tab==='game' ? `<button type="button" class="rb-button" data-build-unequip ${disabled?'disabled':''}>拆卸本角色空幕与驱动</button>` : '',
      operation:preview?`<div class="rb-operation-preview"><h3>${preview.operation==='assembly'?'自动装配预览':'拆卸预览'}</h3><p>${batchPreview?'空幕和驱动将通过一次批量指令提交，完成后整体核验':`共 ${preview.total} 步`}${preview.transfers?` · 从其他角色转移 ${preview.transfers} 件`:''}</p><ol>${preview.items.map(item=>`<li>${item.action==='equip'?'装入':'卸下'} · ${esc(item.character_name)} · ${esc(item.label)} ${esc(item.name)}</li>`).join('')}</ol>${preview.total?`<button class="rb-button rb-button-primary" type="button" data-build-execute ${disabled?'disabled':''}>${batchPreview?'确认一键装配并核验':`确认执行 ${preview.total} 步`}</button>`:'<p>当前装备与方案一致，无需操作。</p>'}<button class="rb-button" type="button" data-build-dismiss ${disabled?'disabled':''}>关闭预览</button></div>`:''
    });
  }

  function calculate(role) {
    if (ultra && !hasPriorities(role)) return;
    clearCalculation(); calculating=true; actionMessage=''; if(!job?.running)job=null;paint();
    const current=generation;
    startSearch(role,{excludeOthers,protectedOwners:[...roleLocks()]},({error,result})=>{
      if (current!==generation || selectedRoleId!==role.id) return;
      calculating=false;
      if (error) actionMessage=error;
      else {proposal=result;actionMessage=proposal.complete?`已比较 ${proposal.schemes_evaluated} 种驱动组合，并在推荐空幕四件套约束内验证为最高分。`:'已找到可用方案，但搜索达到限制，尚未证明为最高分。';}
      paint();
    });
  }

  async function perform(action, role) {
    if(actionBusy)return;
    const current=generation, targetAccount=account, targetRole=role.id;
    if (action === 'priorities') priorityNotice = '正在保存优先级…';
    actionBusy=true;actionMessage='';paint();
    try{
      const status=await request('/inventory/status');
      if(current!==generation||selectedRoleId!==targetRole)throw Error('账号或角色已切换，请重试');
      if (action === 'priorities') {
        const key = draftKey(role.id);
        const result = await request('/inventory/ultra-priorities/save', {
          account: targetAccount, account_uid: snapshot.account_uid, character_id: Number(role.id), priorities: role.draft
        }, status.token);
        if (drafts.get(key) === role.draft) drafts.delete(key);
        if (current !== generation) return;
        snapshot.ultra = result;
        if (selectedRoleId === targetRole) {
          const stale = calculating || proposal;
          clearCalculation();
          const {main, sub} = role.draft;
          priorityNotice = !Object.keys(main).length && !Object.keys(sub).length ? '已清空该角色的优先级。'
            : !Object.keys(main).length || !Object.keys(sub).length ? '已保存。主、副属性各选至少一项后才能评分。'
            : stale ? '已保存优先级，原计算结果已清除。请重新计算配装。' : '优先级已保存，下次启动会自动读取。';
        }
      } else if(action==='save'){
        if(!proposal)throw Error('请先计算方案');
        const protectedRoles=roleLocks();
        const chosenIds=new Set([proposal.core,...proposal.modules.map(row=>row.id)]);
        if(snapshot.items.some(item=>chosenIds.has(item.id)&&item.owner!=null&&String(item.owner)!==role.id&&protectedRoles.has(String(item.owner))))throw Error('方案包含已锁定角色的装备，请重新计算。');
        const saved=await request('/inventory/equipment/save-build',{account:targetAccount,selection_id:snapshot.selection_id,character_id:Number(role.id),...proposal},status.token);
        if(current===generation){snapshot.saved_plans||={};snapshot.saved_plans[role.id]=saved;actionMessage='方案已保存，可在游戏配装中自动装配。';}
      }else if(action==='equip'||action==='unequip'){
        const path=action==='equip'?'/inventory/equipment/saved-preview':'/inventory/equipment/preview';
        const body=action==='equip'?{account:targetAccount,character_id:Number(role.id)}:{account:targetAccount,character_ids:[Number(role.id)],categories:['drive','tape']};
        const preview=await request(path,body,status.token);
        if(current===generation&&selectedRoleId===targetRole)operationPreview=preview;
      }else if(action==='delete'){
        if(!snapshot?.saved_plans?.[role.id])throw Error('该角色没有已保存方案，请刷新快照');
        await request('/inventory/equipment/delete-build',{account:targetAccount,character_id:Number(role.id)},status.token);
        if(current===generation&&selectedRoleId===targetRole){delete snapshot.saved_plans[role.id];proposal=null;operationPreview=null;globalNotice=`${role.name} 的已保存方案已删除`;}
      }else if(action==='execute'){
        if(!operationPreview?.token)throw Error('请重新生成操作预览');
        job=await request('/inventory/equipment/start',{token:operationPreview.token},status.token);operationPreview=null;
        pollOperation(targetAccount);
      }else if(action==='cancel'){
        if(!status.equipment_job?.running || status.equipment_job.account!==job?.account)throw Error('后台任务状态已变化，请重新查询后操作');
        job=await request('/inventory/equipment/cancel',{},status.token);
        pollOperation(job.account);
      }
    }catch(error){
      if (current === generation && selectedRoleId === targetRole) {
        if (action === 'priorities') priorityNotice = error.message;
        else actionMessage = error.message;
      }
    }
    finally{actionBusy=false;paint();}
  }

  async function pollOperation(targetAccount,failures=0) {
    clearTimeout(pollTimer);const currentPoll=++pollGeneration;
    try{
      const status=await request('/inventory/status');
      if(currentPoll!==pollGeneration)return;
      const current=status.equipment_job;
      if(!current||current.account!==targetAccount)throw Error('操作状态已变化，请刷新快照核对');
      job=current;paint();
      if(current.running || status.native_operation || status.job?.running){
        if(!current.running){
          job={...current,running:true,message:'装配结果已核验，正在载入最新装备快照…'};
          paint();
        }
        pollTimer=setTimeout(()=>pollOperation(targetAccount),800);
      }
      else if(account===targetAccount){clearCalculation();await load(targetAccount);}
    }catch(error){
      if(currentPoll!==pollGeneration)return;
      job={...job,account:targetAccount,running:true,unknown:true,message:'执行状态待确认：'+error.message+(job?.batch_active?'。批量指令已提交，请重新查询结果。':'。可停止操作或重新查询。')};paint();
      if(failures<4)pollTimer=setTimeout(()=>pollOperation(targetAccount,failures+1),Math.min(1000*2**failures,5000));
    }
  }


  function switchTab(next) {
    const fromEditor = tab === 'priorities';
    operationPreview = null;
    globalNotice = actionMessage = priorityNotice = '';
    if (!job?.running) job = null;
    tab = next;
    paint();
    if (fromEditor && next !== 'priorities') {
      const detail = root().querySelector('.rb-detail');
      if (detail?.getBoundingClientRect().top < 68) detail.scrollIntoView({block:'start'});
    }
  }

  function bindPriorities(panel, role) {
    panel.querySelector('[data-edit-priorities]')?.addEventListener('click', () => switchTab('priorities'));
    const editor = panel.querySelector('.rb-priorities');
    if (!editor) return;
    function update(draft, input) {
      if (draft) drafts.set(draftKey(role.id), draft);
      else drafts.delete(draftKey(role.id));
      priorityNotice = '';
      paint();
      if (input) panel.querySelector(`input[name="${input.name}"]:checked`)?.focus({preventScroll:true});
    }
    editor.addEventListener('change', event => update(priorities.readDraft(editor, role.cassette), event.target));
    editor.querySelector('[data-clear-priorities]').onclick = () => update(priorities.readDraft(null, role.cassette));
    editor.querySelector('[data-undo-priorities]')?.addEventListener('click', () => update(null));
    editor.querySelector('[data-save-priorities]').onclick = () => perform('priorities', role);
    editor.querySelector('[data-priority-calculate]')?.addEventListener('click', () => switchTab('calculate'));
  }

  function paint(searchOnly = false) {
    const panel = root(); if (!panel) return;
    panel.classList.add("rb-workspace");
    const term = nameKey(query);
    const lockedRoles = roleLocks();
    const owned = roles(), visible=tab==='game'?owned.filter(role=>Object.prototype.hasOwnProperty.call(snapshot?.saved_plans||{},role.id)):owned, filtered = visible.filter(role => nameKey(role.name).includes(term) || nameKey(role.data?.id).includes(term));
    if (!filtered.some(role => role.id === selectedRoleId) && !(loading && selectedRoleId)) { clearCalculation();priorityNotice='';selectedRoleId = filtered[0]?.id || ""; }
    const selected = filtered.find(role => role.id === selectedRoleId);
    const tabs = [['calculate', '计算配装'], ['game', '游戏配装']];
    if (ultra) tabs.unshift(['priorities', '优先级自定义']);
    const header = `<header class="rb-header"><h1 id="userRoleBuild${ultra ? 'Ultra' : 'Plus'}Title">配装</h1>
      <nav class="user-role-build-tabs rb-tabs" aria-label="角色配装功能">${tabs.map(([id, label]) => `<button type="button" data-role-build-tab="${id}" aria-pressed="${tab === id}">${label}</button>`).join('')}</nav>
      <div class="rb-account"><span class="rb-status-dot${snapshot?.ready ? ' is-ready' : ''}"></span>${esc(snapshot?.account_uid ? 'UID ' + snapshot.account_uid : '尚未读取 UID')}<small>角色配装 ${ultra ? 'Ultra' : 'PLUS'}</small><button type="button" class="rb-button" data-role-unlock-all ${!snapshot?.account_uid||!lockedRoles.size||loading||actionBusy||job?.running?'disabled':''}>解锁全部</button></div></header>
      <div class="rb-toolbar"><label class="rb-search"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" data-role-search aria-label="${tab==='game'?'搜索已保存方案的角色':'搜索已读取的持有角色'}" placeholder="${tab==='game'?'搜索已保存方案的角色':'搜索已读取的持有角色'}" value="${esc(query)}"></label><button class="rb-button" type="button" data-role-refresh ${loading ? 'disabled' : ''}>${loading ? '载入中…' : '刷新本机快照'}</button><button class="rb-button rb-button-primary" type="button" data-go-read ${nativeReadBusy || !window.KekeVision?.isRiskModeEnabled()?'disabled':''} title="${window.KekeVision?.isRiskModeEnabled()?'读取当前游戏账号数据':'请先在读取数据中启用风险模式'}">${nativeReadBusy?'DLL读取中…':'读取游戏数据'}</button></div>`;
    const content = `${globalNotice?`<p class="rb-action-notice rb-global-notice" role="status">${esc(globalNotice)}</p>`:''}<div class="rb-roster-heading"><span>${tab==='game'?'已保存方案':'已持有角色'} <b>${visible.length}</b></span><small>${tab==='game'?'仅显示当前账号已保存方案的角色':'仅显示当前账号游戏快照中的角色'}</small></div><div class="rb-roster" aria-label="${tab==='game'?'已保存方案的角色':'已读取的持有角色'}">${filtered.map(role => {
      const saved=snapshot?.saved_plans?.[role.id];
      const plan=tab==='game'?(saved?.valid?saved:null):(tab==='calculate'&&role.id===selectedRoleId?proposal:null);
      const result = ultra && !hasPriorities(role) ? null : assessment(role,plan).overall;
      const incomplete = ultra && !hasPriorities(role);
      const status = tab === 'game' && !saved?.valid ? '方案需重新计算'
        : result ? '总分 ' + score(result.total) + ' · ' + result.grade
        : incomplete ? '待设置优先级' : role.cassette ? '待评分' : '推荐待配置';
      const editing = tab === 'priorities' && role.draft;
      return `<button type="button" class="rb-role-card" data-cassette-score-role="${esc(role.id)}" aria-pressed="${role.id === selectedRoleId}">${avatar(role)}${lockedRoles.has(role.id)?`<span class="rb-role-lock-badge" title="当前角色装备已锁定" aria-label="装备已锁定">${lockIcon()}</span>`:''}<span><b>${esc(role.name)}</b><small>${editing ? '优先级未保存' : status}</small></span><i class="${editing ? 'is-draft' : incomplete ? 'is-unconfigured' : ''}" aria-hidden="true"></i></button>`;
    }).join('') || `<div class="rb-empty">${loading ? '正在载入当前账号角色…' : !snapshot?.ready ? esc(message || snapshot?.message || '请先读取游戏数据，载入已持有角色。') : tab==='game' ? (visible.length?'没有匹配的已保存方案':'暂无已保存方案，请先在计算配装中计算并保存。') : owned.length ? '没有匹配的已持有角色' : '该快照未包含持有角色，请重新读取游戏数据。'}</div>`}</div>${selected ? details(selected,{tab,proposal,actions,loading,actionBusy,job,priorityNotice}) : ''}<footer class="rb-source">${snapshot?.ready ? `已保存快照 · ${esc(formatLocalTime(snapshot.saved_at))} · ${esc(snapshot.equipment_count ?? snapshot.items?.length ?? 0)} 件装备` : esc(message || '角色和装备均使用本机账号读取快照')}</footer>`;
    present(panel,header,content,{
      selected, searchOnly, switchTab, calculate,
      search(value) { query=value; paint(true); },
      select(id) { clearCalculation();globalNotice=actionMessage=priorityNotice='';selectedRoleId=id;paint(); },
      exclude(checked) { excludeOthers=checked; clearCalculation();paint(); },
      stop() { clearCalculation(); actionMessage='计算已停止'; paint(); },
      dismiss() { operationPreview=null;paint(); }
    });
    if (ultra && selected) bindPriorities(panel, selected);
    panel.querySelector('[data-role-lock]')?.addEventListener('click',()=>selected&&toggleRoleLock(selected));
    panel.querySelector('[data-build-status]')?.addEventListener('click',()=>pollOperation(job.account));
    if (searchOnly) return;
    panel.querySelector('[data-role-unlock-all]')?.addEventListener('click',unlockAllRoles);
    panel.querySelector("[data-role-refresh]")?.addEventListener("click", () => load());
    panel.querySelector("[data-go-read]")?.addEventListener("click", async () => {
      if(nativeReadBusy || !window.KekeVision?.isRiskModeEnabled())return;
      nativeReadBusy=true;globalNotice='正在启动 DLL 原生读取…';paint();
      try {
        if(!window.KekeVision?.startNativeRead)throw Error('DLL 原生读取入口不可用，请重启应用后重试。');
        await window.KekeVision.startNativeRead(account);
        globalNotice='DLL 原生读取已启动，完成后会自动刷新角色与装备快照。';paint();
      } catch(error) {
        nativeReadBusy=false;globalNotice=error.message;paint();
      }
    });
  }

  async function load() {
    const previousUid=snapshot?.account_uid;clearCalculation();const current = ++generation; loading = true; snapshot = null; message = ""; globalNotice=priorityNotice='';paint();
    try {
      const status = await request("/inventory/status");
      window.KekeVision?.syncRiskState(status.native_risk);
      if (current !== generation) return;
      if (!status.job?.running && ['error','partial','cancelled'].includes(status.job?.outcome)) {
        globalNotice = status.job.message;
      }
      accountProfiles = status.account_profiles || [];
      account = status.config?.native_account || "";
      const nativeProfile = accountProfiles.find(profile => profile.account === account);
      if (!nativeProfile?.uid) throw Error("尚无已绑定 UID 的原生装备快照。请核对本机账号资料。");
      if (status.job?.running || status.native_operation) throw Error("正在读取或操作装备，请完成后刷新快照。");
      const data = await request("/inventory/equipment/inspect", ultra ? { account, ultra: true } : { account }, status.token);
      if (current !== generation) return;
      if(previousUid&&data.account_uid&&String(previousUid)!==String(data.account_uid))selectedRoleId='';
      snapshot = data;
    } catch (error) { if (current !== generation) return; snapshot = null; message = error.message; }
    if (current === generation) { loading = false; paint(); }
  }

  window.addEventListener?.("storage", event => {
    if (event.key === null || event.key === locksKey()) {
      clearCalculation();
      actionMessage = priorityNotice = '';
      if (!root()?.hidden) paint();
    }
  });
  window.addEventListener?.("keke-native-risk-changed", () => { if (!root()?.hidden) paint(); });
  window.addEventListener?.('keke-account-deleted',event=>{
    for (const key of drafts.keys()) if (key.startsWith(event.detail?.uid + ':')) drafts.delete(key);
    if(event.detail?.account!==account)return;
    clearCalculation();++generation;snapshot=null;account='';selectedRoleId='';operationPreview=null;globalNotice='账号数据已删除';
    if(!root()?.hidden)load();
  });
  window.addEventListener?.("keke-inventory-synced", () => { nativeReadBusy=false;if (!root()?.hidden) load(); });
  return {
    renderPreview(edition, example) {
      if (!document.body.classList.contains('guide-demo')) return;
      ultra = edition === 'ultra';
      ({tab, snapshot, proposal, operationPreview, job, selectedRoleId, calculating, actionMessage} = example);
      drafts.clear();
      if (example.draft) drafts.set(draftKey(selectedRoleId), example.draft);
      paint();
    },
    render(edition = 'plus') {
      if (ultra !== (edition === 'ultra')) {
        root()?.replaceChildren();
        ultra = edition === 'ultra';
        tab = ultra ? 'priorities' : 'calculate';
        excludeOthers = true;
        actionMessage = '';
      }
      query = ""; account = ""; load();
    },
    setSnapshot(value) { clearCalculation();++generation; loading = false; message = priorityNotice = ""; snapshot = value; account = value?.account || ""; paint(); }
  };
})();
