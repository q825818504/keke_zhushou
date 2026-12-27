/* Shared view for standard, PLUS and Ultra. Each instance owns an independent
   item index and confirmation dialog. Snapshot reads, commands and source
   selection stay in the corresponding controller. */
window.KekeRoleView = (() => {
  const esc = escapeHtml;
  const hasPriorities = role => Boolean(role.cassette?.recommended_main_affixes?.length && role.cassette?.recommended_sub_affixes?.length);
  const score = value => Number.isFinite(value) ? value.toFixed(1) : "—";
  // Native names include presentation quotes, e.g. 「零」 vs encyclopedia 零.
  const nameKey = value => String(value ?? "").normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, "").toLowerCase();
  const statName = value => value?.names?.zh_cn || value?.name || value?.property_id || value?.id || "未知属性";
  const stats = item => [...(item.main_stats || item.main_attributes || []), ...(item.sub_stats || item.sub_attributes || [])];
  const percent = value => value?.percent === true || value?.is_percent === true;
  const amount = value => Number(value.value) * (percent(value) ? 100 : 1);
  const formatter = new Intl.NumberFormat("zh-CN");
  const number = value => formatter.format(Number(value.toFixed(2)));

  const request=(path,body,token)=>localRequest(path,body,token,{invalid:'桌面读取服务没有返回有效数据'});

  // Viewboxes trim padding in the bundled sprites. Purple and blue art
  // share identical bounds. Keep unknown paths on the full 256px canvas.
  const imageRoot = "data/resources/encyclopedia/driver_blocks/site/images/drivers/";
  const boundsByImage = {
    "blue/type2-h":[55,89,144,77],
    "blue/type2-v":[89,54,77,144],
    "blue/type3-h":[30,93,193,70],
    "blue/type3-l-lb":[54,55,145,144],
    "blue/type3-l-lt":[54,55,145,144],
    "blue/type3-l-rb":[55,54,144,144],
    "blue/type3-l-rt":[55,55,144,144],
    "blue/type3-v":[92,33,70,191],
    "blue/type4-h":[18,92,220,61],
    "blue/type4-v":[97,19,60,217],
    "blue/type4-z-h":[34,63,192,131],
    "blue/type4-z-v":[63,33,131,192],
    "gold/type2-h":[55,88,144,77],
    "gold/type2-v":[89,53,77,144],
    "gold/type3-h":[30,92,193,70],
    "gold/type3-l-lb":[54,54,145,144],
    "gold/type3-l-lt":[54,54,145,144],
    "gold/type3-l-rb":[55,53,144,144],
    "gold/type3-l-rt":[55,54,144,144],
    "gold/type3-v":[92,32,70,191],
    "gold/type4-h":[18,91,220,61],
    "gold/type4-v":[97,18,60,217],
    "gold/type4-z-h":[34,62,192,131],
    "gold/type4-z-v":[63,32,131,192],
    "icons/icon_attri_baoji":[14,14,100,100],
    "icons/icon_attri_baojishanghai":[14,14,100,100],
    "icons/icon_attri_fangyu":[32,28,64,82],
    "icons/icon_attri_gongji":[23,29,82,71],
    "icons/icon_attri_kangxing":[18,25,92,78],
    "icons/icon_attri_shengming":[16,22,96,84],
    "icons/Icon_attri_strength_qingxian":[18,34,92,60],
    "icons/Icon_attri_surpass":[28,21,72,87]
  };
  function driverBounds(path) {
    if (typeof path === "string" && path.startsWith(imageRoot) && path.endsWith(".webp")) {
      const key = path.slice(imageRoot.length,-5).replace(/^purple\//,"blue/");
      if (Object.hasOwn(boundsByImage,key)) return boundsByImage[key];
    }
    return [0,0,256,256];
  }
  const scorer = () => window.KekeCassetteScoring;
  function quality(item) {
    const value = String(item.rarity || '').toLowerCase();
    return /orange|gold|金/.test(value) ? 'gold' : /purple|紫/.test(value) ? 'purple' : 'blue';
  }
  function gradeBadge(value) {
    const grade = scorer()?.grade(value);
    return grade ? `<b class="rb-grade rb-grade-${grade.toLowerCase()}">${grade}</b>` : '<span class="rb-muted">待评分</span>';
  }
  function pieceOutline(item) {
    const cells=item.cells||[], keys=new Set(cells.map(([r,c])=>`${r}:${c}`));
    const rows=Math.max(...cells.map(p=>p[0]))+1, columns=Math.max(...cells.map(p=>p[1]))+1;
    const edges=[];
    for(const [r,c] of cells){
      const x=c*100,y=r*100;
      if(!keys.has(`${r-1}:${c}`))edges.push(`M${x},${y}h100`);
      if(!keys.has(`${r+1}:${c}`))edges.push(`M${x},${y+100}h100`);
      if(!keys.has(`${r}:${c-1}`))edges.push(`M${x},${y}v100`);
      if(!keys.has(`${r}:${c+1}`))edges.push(`M${x+100},${y}v100`);
    }
    return `<svg class="rb-piece-outline rb-quality-${quality(item)}" viewBox="-2 -2 ${columns*100+4} ${rows*100+4}" preserveAspectRatio="none" aria-hidden="true"><path class="rb-piece-edge-separation" d="${edges.join('')}"/><path class="rb-piece-edge-highlight" d="${edges.join('')}"/></svg>`;
  }

  function avatar(role) {
    return role.data?.icon ? `<img src="${esc(role.data.icon)}" alt="" loading="lazy">` : `<span>${esc(role.name.slice(0, 1))}</span>`;
  }

  function statChips(attributes, main = false) {
    return (attributes || []).map(attribute => `<span class="rb-stat-chip${main ? ' rb-main-stat' : ''}">${main ? '<small>主</small>' : ''}${esc(statName(attribute))}${Number.isFinite(attribute.value) ? ` <b>${number(amount(attribute))}${percent(attribute) ? "%" : ""}</b>` : ""}</span>`).join("") || `<span class="rb-muted">${main ? '主' : '副'}属性尚未读取</span>`;
  }

  function tapeImage(item) {
    const catalog = tapeCatalogFor(item);
    const path = catalog?.images?.[quality(item)]?.local_path;
    return path ? `<img class="rb-tape-art" src="${esc(path)}" alt="${esc(catalog.name)}">` : '<span class="rb-muted">空幕图片待匹配</span>';
  }

  function summary(items, title='当前装备属性汇总') {
    const totals = new Map();
    items.flatMap(stats).forEach(attribute => {
      if (!Number.isFinite(attribute.value)) return;
      const name = statName(attribute), key = `${name}:${percent(attribute)}`;
      const total = totals.get(key) || { name, percent: percent(attribute), value: 0 };
      total.value += amount(attribute); totals.set(key, total);
    });
    return `<section class="rb-summary"><h3>${esc(title)}</h3><dl>${[...totals.values()].map(row => `<div><dt>${esc(row.name)}</dt><dd>+${number(row.value)}${row.percent ? "%" : ""}</dd></div>`).join("") || '<div><dt>没有可展示的装备属性</dt><dd>—</dd></div>'}</dl><p>只合计装备词条，未计角色基础属性与套装效果。</p></section>`;
  }

  function tapeCatalogFor(item, role) {
    const catalog=window.skyCurtainKnowledge?.items||[];
    const key = nameKey(item?.name);
    return catalog.find(row=>nameKey(row.name)===key) || (role && catalog.find(row=>row.id===role.cassette?.id));
  }
  function create({snapshot, shapeId, boardLabel, perform, standard=false, ultra=()=>false, formatTime=value=>value}) {
    // A stopped task can still have an event waiting on the main thread. Each
    // controller owns a separate worker, even if the role and account match.
    let worker;
    function stopSearch() {
      worker?.terminate();
      worker = null;
    }
    function startSearch(role, options, done) {
      try {
        const thread = worker = new Worker("loadout_worker.js");
        const finish = data => {
          if (thread !== worker) return;
          stopSearch();
          done(data);
        };
        thread.onmessage = event => finish(event.data);
        thread.onerror = () => finish({error:"计算线程无法运行，请刷新重试。"});
        thread.postMessage({snapshot:snapshot(), characterId:role.id, cassette:role.cassette, ...options,
          driverCatalog:window.driverBlockKnowledge, tapeCatalog:window.skyCurtainKnowledge});
      } catch (error) {
        stopSearch();
        done({error:error.message});
      }
    }
    let pendingDeleteRole=null, deleteDialog=null;
    function openDeleteConfirmation(role) {
      if(!deleteDialog){
        deleteDialog=document.createElement('dialog');
        deleteDialog.className='rb-confirm-dialog';
        deleteDialog.setAttribute('aria-labelledby','rbDeleteTitle');
        deleteDialog.setAttribute('aria-describedby','rbDeleteMessage');
        deleteDialog.innerHTML='<h2 id="rbDeleteTitle">删除已保存方案</h2><p id="rbDeleteMessage" data-delete-message></p><div class="rb-confirm-actions"><button type="button" class="rb-button rb-confirm-cancel" data-delete-cancel>取消</button><button type="button" class="rb-button rb-confirm-accept" data-delete-accept>删除方案</button></div>';
        document.body.append(deleteDialog);
        deleteDialog.querySelector('[data-delete-cancel]').addEventListener('click',()=>{pendingDeleteRole=null;deleteDialog.close();});
        deleteDialog.querySelector('[data-delete-accept]').addEventListener('click',()=>{const roleToDelete=pendingDeleteRole;pendingDeleteRole=null;deleteDialog.close();if(roleToDelete)perform('delete',roleToDelete);});
        deleteDialog.addEventListener('cancel',()=>{pendingDeleteRole=null;});
        deleteDialog.addEventListener('click',event=>{if(event.target===deleteDialog){pendingDeleteRole=null;deleteDialog.close();}});
      }
      pendingDeleteRole=role;
      deleteDialog.querySelector('[data-delete-message]').textContent=`确定删除${role.name}的已保存方案？此操作无法撤销。`;
      if(!deleteDialog.open)deleteDialog.showModal();
    }
    function driveCatalog(item) {
      const id = shapeId(item);
      return (window.driverBlockKnowledge?.items || []).find(row => id ? row.id === id :
        row.source_data?.type_geometry?.replace('EquipmentGeometry_', '') === String(item.shape).replace('EquipmentGeometry_', ''));
    }
    // Owner buckets are rebuilt only when the snapshot item array changes; the
    // per-role lookup keeps the original array order inside each bucket.
    const indexes = new WeakMap();
    function gearIndex() {
      const items = snapshot()?.items || [];
      const cached = indexes.get(items);
      if (cached?.length === items.length) return cached;
      const map = new Map(), byId = new Map();
      for (const item of items) {
        // Standard snapshots use first-match lookup, PLUS uses last.
        if (!standard || !byId.has(item.id)) byId.set(item.id,item);
        if (item.owner == null) continue;
        const key = String(item.owner);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(item);
      }
      const index = {length:items.length,map,byId};
      indexes.set(items,index);
      return index;
    }
    function equippedFor(role) {
      return (gearIndex().map.get(role.id) || []).slice();
    }

    const previews = new WeakMap();
    function assessment(role, plan=null) {
      const known = previews.get(role);
      if (known && known.plan === plan) return known.value;
      const planned=plan?proposedItems(plan):null;
      const items = planned?[...(planned.tape?[planned.tape]:[]),...planned.drives]:equippedFor(role), tapes = items.filter(item => item.category === 'tape'), drives = items.filter(item => item.category === 'drive');
      const catalog = tapeCatalogFor(tapes[0],role);
      const configured = hasPriorities(role);
      const batch = scorer()?.forCassette(role.cassette);
      const tape = configured && tapes.length === 1 && (tapes[0].main_stats || tapes[0].main_attributes)?.length && (tapes[0].sub_stats || tapes[0].sub_attributes)?.length ? batch?.scoreItem(tapes[0],catalog) : null;
      const driveScores = drives.map(item => ({ item, ...(!ultra() || configured ? batch?.scoreDrive(item,driveCatalog(item)) : null) }));
      const overall = configured ? scorer()?.scoreLoadout(tapes.length ? tape?.score : 0, driveScores, role.native.board) : null;
      const value = {items, tapes, drives, tape, driveScores, overall};
      previews.set(role,{plan,value});
      return value;
    }
    function driveImage(item, boardImage = false) {
      const catalog = driveCatalog(item), tier = quality(item);
      const path = Object.values(catalog?.qualities || {}).find(row => row.images?.[tier])?.images[tier]?.local_path;
      if (!path) return '<span class="rb-muted">形状未识别</span>';
      const bounds = driverBounds(path);
      return `<svg class="rb-drive-art${boardImage ? ' is-board-art' : ''}" viewBox="${bounds.join(' ')}" preserveAspectRatio="${boardImage ? 'none' : 'xMidYMid meet'}" role="img" aria-label="${esc(item.name || '驱动块')}"><image href="${esc(path)}" width="256" height="256"/></svg>`;
    }

    function board(role, drives, numbered=false) {
      if (!Array.isArray(role.native.board) || !role.native.board.length) return '<div class="rb-board-empty">该角色盘面尚未识别</div>';
      const active = new Set(role.native.board.map(([r, c]) => `${r}:${c}`)), occupied = new Map();
      drives.forEach((item, index) => {
        if (!item.placement || !Array.isArray(item.cells)) return;
        item.cells.forEach(([r, c]) => occupied.set(`${r + item.placement.row}:${c + item.placement.column}`, { item, index }));
      });
      const art = [], outlines = [];
      for (const item of drives) {
        if (!item.placement || !item.cells?.length) continue;
        const rows = item.cells.map(cell => cell[0]), columns = item.cells.map(cell => cell[1]);
        const minR = Math.min(...rows), minC = Math.min(...columns), height = Math.max(...rows)-minR+1, width = Math.max(...columns)-minC+1;
        const style = `grid-row:${item.placement.row+minR} / span ${height};grid-column:${item.placement.column+minC} / span ${width}`;
        art.push(`<div class="rb-board-piece rb-board-art-layer" style="${style}" title="${esc(item.label+' · '+item.name)}">${driveImage(item,true)}</div>`);
        outlines.push(`<div class="rb-board-piece rb-board-outline-layer" style="${style}" aria-hidden="true">${pieceOutline(item)}</div>`);
      }
      return `<div class="rb-board" role="img" aria-label="${esc(role.name)}${boardLabel()}">${Array.from({ length: 25 }, (_, i) => {
        const key = `${Math.floor(i / 5) + 1}:${i % 5 + 1}`, piece = occupied.get(key);
        return `<span class="rb-board-cell${!active.has(key) ? " is-disabled" : ""}${piece ? ` is-filled rb-piece-${piece.index % 6}` : ""}" style="grid-row:${Math.floor(i / 5)+1};grid-column:${i%5+1}" title="${esc(piece ? piece.item.label + ' · ' + piece.item.name : active.has(key) ? '空槽' : '不可用槽位')}"></span>`;
      }).join("")}${art.join("")}${outlines.join("")}${numbered?drives.map((item,index)=>{
        if(!item.placement || !item.cells?.length)return '';
        const [r,c]=[...item.cells].sort(([a,b],[x,y])=>a-x || b-y)[0];
        return `<b class="rb-piece-index" data-piece-number="${index+1}" style="grid-row:${r+item.placement.row};grid-column:${c+item.placement.column}">${index+1}</b>`;
      }).join(''):''}</div>`;
    }

    function gearRow(item, kind, entry) {
      const value = entry?.score;
      const breakdown = entry?.subBreakdown;
      const parts = breakdown ? `<p class="rb-gear-score-parts">
        ${kind === '空幕' ? `<span class="rb-item-breakdown">主属性 ${score(entry.mainPoints)} / 60 · 副属性 ${score(entry.subPoints)} / 40</span>` : ''}
        <span class="rb-sub-breakdown"><b>副属性命中 ${breakdown.hitCount}/4</b><span>基础 ${Number(breakdown.basePoints.toFixed(2))} + 奖励 ${Number(breakdown.bonusPoints.toFixed(2))}</span></span>
      </p>` : '';
      return `<article class="rb-gear-row"><div class="rb-gear-symbol">${kind === '驱动' ? driveImage(item) : tapeImage(item)}</div><div class="rb-gear-copy"><div class="rb-gear-title"><b>${esc(item.name || kind)}</b><span>${esc(item.label || '')}</span>${item.level != null ? `<span>强化 +${esc(item.level)}</span>` : ''}${statChips(item.main_stats || item.main_attributes, true)}</div><div class="rb-stat-chips rb-sub-stats">${statChips(item.sub_stats || item.sub_attributes)}</div>${parts}</div><div class="rb-item-score"><span><strong>${score(value)}</strong><small>/100</small></span>${gradeBadge(value)}</div></article>`;
    }

    function proposedItems(plan) {
      const index=gearIndex().byId;
      const tape=index.get(plan.core);
      const drives=plan.modules.map(position=>{
        const item=index.get(position.id);
        return item ? {...item,placement:{row:position.row,column:position.column}} : null;
      }).filter(Boolean);
      return {tape,drives};
    }

    function planView(role, plan, saved=false) {
      const {tape,drives}=proposedItems(plan);
      const transfers=[...(tape?[tape]:[]),...drives].filter(item=>item.owner!=null&&String(item.owner)!==role.id).length;
      return `<div class="rb-plan-context"><p>${saved?'已保存方案 · '+esc(formatTime(plan.saved_at)):plan.complete?'计算结果 · 推荐空幕四件套内最高分':'计算结果 · 搜索未证实最优'} · ${!saved&&plan.schemes_evaluated?`已比较 ${esc(plan.schemes_evaluated)} 种驱动组合 · `:''}${plan.exclude_others?'不使用其他角色装备':'允许转移其他角色装备'}${transfers?(standard?' · 将转移 ':' · 其他角色持有 ')+transfers+' 件':''}${plan.skipped?' · '+plan.skipped+' 件数据不完整未参与':''}</p><span>下方盘面、装备、属性汇总和评分均展示此方案${saved?'':'，保存与计算不会改动游戏装备'}。</span></div>`;
    }

    function actionPanel(role, {tab,disabled,calculating,excludeOthers,proposal,operation,operationStatus,actionMessage,lock='',extra='',alias=''}) {
      const data=snapshot(), saved=data?.saved_plans?.[role.id];
      const chosen=tab==='calculate'?proposal:saved?.valid?saved:null;
      return `<section class="rb-actions">
        <div class="rb-section-heading"><h3>${tab==='calculate'?'毕业配装计算':standard?'保存方案与游戏内装配':'保存方案与游戏操作'}</h3>${lock}</div>${tab==='calculate'?`
        <label class="rb-exclude"><input type="checkbox" data-build-exclude ${excludeOthers?'checked':''} ${disabled?'disabled':''}>不使用其他角色已装备的驱动与空幕<span>${standard?'未确认装备归属的条目仍会进入候选':'本角色当前装备仍参与'}</span></label>
        <div class="rb-action-buttons"><button type="button" class="rb-button rb-button-primary" data-build-calculate ${disabled || (standard ? !data?.ready : ultra() && !hasPriorities(role)) ?'disabled':''}>${calculating?'正在搜索合法搭配…':'计算毕业配装'}</button>${calculating?'<button type="button" class="rb-button" data-build-stop>停止计算</button>':''}
        <button type="button" class="rb-button" data-build-save ${disabled||!proposal?'disabled':''}>保存该角色方案</button></div>${ultra() ? '<p class="rb-shared-plan-note">与 PLUS 共用角色方案，保存会替换该角色的原方案。</p>' : ''}`:`
        <div class="rb-action-buttons"><button type="button" class="rb-button rb-button-primary" data-build-equip ${disabled||!saved?.valid?'disabled':''}>自动装配已保存方案</button>${extra}</div>${alias}${!saved?'<p class="rb-muted">请先在计算配装中计算并保存该角色方案。</p>':!saved.valid?`<p class="rb-action-notice">${esc(saved.reason)}。请重新计算并保存。</p>`:''}`}
        ${chosen?planView(role,chosen,tab==='game'):''}${operation}${operationStatus}${actionMessage?`<p class="rb-action-notice" role="status">${esc(actionMessage)}</p>`:''}</section>`;
    }

    function details(role, {tab,proposal,actions,loading,actionBusy,job,priorityNotice}) {
      const data=snapshot(), priorities=window.KekeUltraPriorities, custom=ultra();
      const saved=data?.saved_plans?.[role.id];
      const deleteButton=!standard&&tab==='game'&&saved?`<button type="button" class="rb-button rb-delete-plan" data-build-delete aria-label="删除${esc(role.name)}的已保存方案" ${loading||actionBusy||job?.running?'disabled':''}>删除此方案</button>`:'';
      if(tab==='game'&&!saved?.valid)return `<section class="rb-detail"><header class="rb-detail-heading"><div class="rb-selected-role">${avatar(role)}<h2>${esc(role.name)}</h2></div>
        <div class="rb-detail-side">${deleteButton}</div></header>${actions(role)}</section>`;
      const plan=tab==='calculate'?proposal:tab==='game'?saved:null;
      const { items, tapes, drives, tape, driveScores, overall } = assessment(role,plan);
      const incomplete = custom && !hasPriorities(role);
      const heading = `<section class="rb-detail"><header class="rb-detail-heading"><div class="rb-selected-role">${avatar(role)}<div><h2>${esc(role.name)}</h2><span>${plan?(tab==='game'?'已保存方案':'计算结果预览'):'当前游戏快照'} · 空幕 ${tapes.length} / 驱动 ${drives.length}</span></div></div>
        <div class="rb-detail-side">
        <div class="rb-build-metrics"><div><span>空幕毕业率</span><b>${incomplete ? '—' : tapes.length ? score(tape?.score) : '0.0'}<small>%</small></b></div><div><span>配装毕业率</span><b>${score(overall?.graduation)}<small>%</small></b></div>
        <div class="rb-score-total"><span>总分</span><b>${score(overall?.total)}</b><small>/ 200</small>${gradeBadge(overall?.graduation)}</div></div>${deleteButton}</div></header>`;
      if (tab === 'priorities') return `${heading}${priorities.editor(role, priorityNotice, data.ultra, actionBusy)}</section>`;
      const setup = custom ? priorities.summary(role) + (incomplete ? '<p class="rb-action-notice">请先为该角色设置至少一项主属性和一项副属性，才能评分和计算配装。</p>' : '') : '';
      return `${heading}${setup}${actions(role)}
        <div class="rb-loadout-overview"><section class="rb-board-section"><h3>${plan?'方案驱动盘面':'当前驱动盘面'}</h3>${board(role, drives)}<p>${overall ? `已填 ${overall.filled} / ${overall.capacity} 格 · 驱动盘面 ${score(overall.driveScore)} / 100` : '读取快照中的摆放位置'}</p></section>${summary(items,plan?'方案装备属性汇总':'当前装备属性汇总')}</div>
        <section class="rb-current-gear">
        <div class="rb-section-heading"><h3>${plan?'方案空幕':'当前空幕'} <span>${tapes.length} 件</span></h3></div>${tapes.map(item => gearRow(item, '空幕', tape)).join('') || '<p class="rb-muted">当前未装备空幕</p>'}
        <div class="rb-section-heading"><h3>${plan?'方案驱动':'当前驱动'} <span>${drives.length} 块</span></h3></div>${driveScores.map(entry => gearRow(entry.item, '驱动', entry)).join('') || '<p class="rb-muted">当前未装备驱动块</p>'}</section>
        <details class="rb-scoring-help"><summary>评分规则与等级</summary>
          <p>${custom ? '评分只使用本角色已保存的 Ultra 优先级。' : '评分使用角色图鉴推荐。'}空幕主属性满分 60 分，P0 至 P5 的主属性权重依次为 25%、40%、55%、70%、85%、100%。未启用的有效主属性按 P0 计。</p>
          <p>${scorer().SUB_RULE}</p>
          <p>${scorer().BONUS_RULE}</p>
          <p>只启用一种 P5 副属性且命中，另外三条均为不同的未启用属性时，金色空幕副属性得 17.5 分，金色驱动得 43.75 分。紫色和蓝色装备的各项得分分别乘 0.8 和 0.6。</p>
          <p>驱动盘面分 = 各驱动评分 × 占格数之和 ÷ 盘面可用格数，空槽计 0 分。总分 = 空幕分 + 驱动盘面分，满分 200；配装毕业率 = 总分 ÷ 200。ACE ≥ 95%、S ≥ 85%、A ≥ 70%、B ≥ 50%，其余 C。</p><p>强化等级不另外加分，套装和实战收益不计分。${standard?"推荐":"优先级"}或读取数据不完整时显示待评分。毕业配装按可用背包装备搜索合法搭配，保存后可在游戏配装中${standard?"预览并执行":"查看方案"}。</p></details>${!overall && !incomplete ? '<p class="rb-muted">总评暂不可用：请确认'+(standard?"角色推荐":"属性优先级")+'、装备属性和盘面位置已完整读取。</p>' : ''}</section>`;
    }

    function present(panel, header, content, {searchOnly, search, selected, select, switchTab, exclude, calculate, stop, dismiss}) {
      const toolbar = panel.querySelector(".rb-toolbar");
      const left = panel.querySelector(".rb-roster")?.scrollLeft || 0;
      if (searchOnly && toolbar) {
        // Replacing the input during composition interrupts the Windows IME.
        while (toolbar.nextSibling) toolbar.nextSibling.remove();
        toolbar.insertAdjacentHTML("afterend",content);
      } else {
        panel.innerHTML = header + content;
        panel.querySelector("[data-role-search]").oninput = event => search(event.target.value);
        panel.querySelectorAll("[data-role-build-tab]").forEach(button => button.onclick = () => switchTab(button.dataset.roleBuildTab));
      }
      const roster = panel.querySelector(".rb-roster");
      if (roster && left) roster.scrollLeft = left;
      panel.querySelectorAll("[data-cassette-score-role]").forEach(button => {
        button.onclick = () => {
          select(button.dataset.cassetteScoreRole);
          window.revealChange?.(panel.querySelector(".rb-detail"));
        };
      });
      panel.querySelector("[data-build-exclude]")?.addEventListener("change",event=>exclude(event.target.checked));
      panel.querySelector("[data-build-calculate]")?.addEventListener("click",()=>selected && calculate(selected));
      panel.querySelector("[data-build-stop]")?.addEventListener("click",stop);
      panel.querySelector("[data-build-delete]")?.addEventListener("click",()=>selected && openDeleteConfirmation(selected));
      panel.querySelector("[data-build-dismiss]")?.addEventListener("click",dismiss);
      for (const action of ["save","equip","unequip","execute","cancel"]) {
        panel.querySelector("[data-build-"+action+"]")?.addEventListener("click",()=>selected && perform(action,selected));
      }
    }
    return {assessment, driveCatalog, details, actionPanel, present, startSearch, stopSearch};
  }
  return {create, esc, nameKey, score, request, scorer, hasPriorities, gradeBadge, avatar, summary, tapeCatalogFor, driverBounds};
})();
