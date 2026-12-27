/* One collection page: native components or local screenshots, with shared account context. */
window.KekeVision = (() => {
  const esc=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const methods={native:'DLL 原生读取',offline:'截图识别 / 文件夹导入',mouse:'鼠标全量扫描',new:'NEW 增量扫描',gamepad:'手柄全量扫描'};
  const nativeTones={success:'success',partial:'warning',error:'error',cancelled:'warning'};
  const nativeDomains={equipment:'装备库存',characters:'角色养成',items:'物品材料',team:'当前队伍',environment:'当前环境'};
  function readProgress(job){
    const seconds=job?.elapsed_seconds;
    if(!Number.isSafeInteger(seconds)||seconds<0)return '';
    const saved=Object.values(job.domains||{}).filter(row=>row.state==='saved').length;
    return `已保存 ${saved} / ${Object.keys(nativeDomains).length} 类 · 用时 ${Math.floor(seconds/60)} 分 ${seconds%60} 秒`;
  }
  const stateTone=text=>{
    const value=String(text||'');
    if(/失败0(?:张|个)|未发现新增|本批次未保存/.test(value))return 'success';
    if(/失败|错误|无法|冲突|不完整|\berror\b|\bexception\b/i.test(value))return 'error';
    if(/正在|连接中|读取中|识别中|准备OCR|检测中/.test(value))return 'working';
    if(/尚未|未发现|未运行|未部署|缺少|请退出|请通过|需要|崩溃|已保留|未通过|未核实|低于/.test(value))return 'warning';
    if(/成功|已保存|已准备|匹配|通过|已发现|已移除|完成/.test(value))return 'success';
    return 'info';
  };
  const statusNotice=(text,tone=stateTone(text))=>`<span class="inventory-status" data-tone="${tone}" role="status" aria-live="polite" aria-atomic="true"><span class="inventory-status-icon" aria-hidden="true"></span>${esc(text)}</span>`;
  const updateNotice=(node,text)=>{node.dataset.tone=stateTone(text);node.innerHTML='<span class="inventory-status-icon" aria-hidden="true"></span>'+esc(text);};
  const stateBadge=(text,tone=stateTone(text))=>`<span class="inventory-state" data-tone="${tone}"><span aria-hidden="true"></span>${esc(text)}</span>`;
  const validUid=value=>/^\d{8,20}$/.test(value) && BigInt(value)<=18446744073709551615n;
  let status=null,nativeStatus=null,batch=null,account='默认账号',accountPinned=false,mode='native',timer=null,history=[],message='',busy=false,page=0;
  let directoryDraft=null,countDraft='',uidDraft=null,nativeUidDraft=null,selectedFiles=[],selectedFileInputs={},requestedBatch=null;
  let directoryPending='',directoryNotice=null,directoryChoices=[],componentPending='';
  let componentFilesOpen=false;
  let riskAcknowledged=false,riskEnabled=false,riskNotice=null;
  const isRiskModeEnabled=()=>riskAcknowledged && riskEnabled;
  function syncRiskState(value){
    const previous=isRiskModeEnabled();
    riskAcknowledged=value?.acknowledged===true;riskEnabled=value?.enabled===true;
    if(previous!==isRiskModeEnabled())window.dispatchEvent(new Event('keke-native-risk-changed'));
  }
  function showRiskNotice(){
    if(riskAcknowledged || riskNotice)return;
    const guide=document.querySelector('#userGuideDialog[open]');
    if(guide){guide.addEventListener('close',showRiskNotice,{once:true});return;}
    const dialog=document.createElement('dialog');riskNotice=dialog;
    dialog.className='inventory-risk-dialog';dialog.id='nativeRiskDialog';
    dialog.setAttribute('aria-labelledby','nativeRiskTitle');dialog.setAttribute('aria-describedby','nativeRiskDescription');
    dialog.innerHTML='<h2 id="nativeRiskTitle">DLL 读取风险提示</h2><p id="nativeRiskDescription">DLL 会在游戏进程内运行并读取游戏数据。1.6 适配组件在加载时启用本机的 1.6 数据布局档案并调整读取等待上限，可能影响游戏流畅度，或在游戏更新后暂时失效。</p><p>风险模式默认关闭。点击“我已了解”后，你仍需主动勾选“启用风险模式”，才能部署组件或使用 DLL 读取。</p><p class="inventory-risk-error" role="status"></p><div class="inventory-actions"><button type="button" class="primary-button">我已了解</button></div>';
    dialog.addEventListener('cancel',event=>event.preventDefault());
    dialog.querySelector('button').onclick=async event=>{
      const button=event.currentTarget;button.disabled=true;
      try{
        if(!nativeStatus?.token)nativeStatus=await request('/inventory/status');
        syncRiskState(await request('/inventory/risk/acknowledge',{}));
        dialog.close();dialog.remove();riskNotice=null;paint();
      }catch(error){dialog.querySelector('[role="status"]').textContent=error.message;button.disabled=false;}
    };
    document.body.append(dialog);dialog.showModal();
  }
  const root=()=>document.querySelector('#userVisionRoute');
  async function request(path,body){
    if(body && ['/inventory/start','/inventory/components/deploy'].includes(path) && !isRiskModeEnabled())
      throw Error('请先在读取数据中启用风险模式，再使用 DLL 读取或部署组件。');
    const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Keke-Inventory':status?.token || nativeStatus?.token || ''},body:JSON.stringify(body)}:{cache:'no-store'});
    let data;try{data=await response.json();}catch{throw Error('当前桌面服务未连接，请使用新版Windows用户端');}
    if(!response.ok)throw Error(data.error || '读取服务不可用');return data;
  }
  const api=(path,body)=>request('/vision/'+path,body);
  async function refresh(){
    if(busy)return;busy=true;
    try{
      const equipmentWasRunning=!!nativeStatus?.equipment_job?.running;
      const nativeReadWasRunning=!!nativeStatus?.job?.running;
      const previousJob=nativeStatus?.job;
      const pollingNative=mode==='native' && nativeReadWasRunning && !status?.job?.running;
      const results=await Promise.allSettled([pollingNative?status:api('status'),request('/inventory/status')]);
      if(results[0].status==='fulfilled')status=results[0].value;
      if(results[1].status==='fulfilled'){nativeStatus=results[1].value;syncRiskState(nativeStatus.native_risk);}
      if(!status && !nativeStatus)throw Error('当前桌面读取服务未连接');
      if(nativeReadWasRunning && !nativeStatus?.job?.running){
        account=nativeStatus?.config?.account||account;accountPinned=true;batch=null;uidDraft=null;nativeUidDraft=null;
      }
      if(nativeStatus?.equipment_job?.running){mode='native';account=nativeStatus.equipment_job.account;}
      else if(nativeStatus?.job.running){mode='native';account=nativeStatus.job.account || nativeStatus.config.account;}
      else if(status?.job.running){mode=status.batch?.mode || mode;account=status.job.account;batch=status.batch;}
      else if(!accountPinned && nativeStatus?.config.account)account=nativeStatus.config.account;
      if(requestedBatch){const id=requestedBatch;requestedBatch=null;batch=await api('batch?account='+encodeURIComponent(account)+'&id='+id);}
      else if(status?.batch && status.batch.account===account && (!batch || batch.id===status.batch.id))batch=status.batch;
      if(mode!=='native' && status && !status.job.running)history=await api('history?account='+encodeURIComponent(account));
      const focused=document.activeElement,panel=root();
      const editing=!equipmentWasRunning && !nativeReadWasRunning && !nativeStatus?.equipment_job?.running && !status?.job.running && !nativeStatus?.job.running && panel?.contains(focused) && focused.matches('input,select,button');
      const progress=panel?.querySelector('[data-native-progress]');
      if(pollingNative && progress && nativeStatus?.job?.running && previousJob.account===nativeStatus.job.account
          && previousJob.message===nativeStatus.job.message && !message){
        progress.textContent=readProgress(nativeStatus.job);
      }else if(!editing)paint();
      clearTimeout(timer);if(status?.job.running || nativeStatus?.job.running || nativeStatus?.equipment_job?.running)timer=setTimeout(refresh,1000);
      if((equipmentWasRunning && !nativeStatus?.equipment_job?.running) || (nativeReadWasRunning && !nativeStatus?.job?.running))
        window.dispatchEvent(new CustomEvent('keke-inventory-synced',{detail:{account:nativeStatus?.config?.account||account}}));
    }catch(error){message=error.message;paint();}finally{busy=false;}
  }
  async function startNativeRead(value){
    if(!isRiskModeEnabled())throw Error('请先在读取数据中启用风险模式，再读取游戏数据。');
    if(!nativeStatus?.token)nativeStatus=await request('/inventory/status');
    if(nativeStatus?.job?.running || nativeStatus?.native_operation || nativeStatus?.equipment_job?.running)
      throw Error('当前已有读取或装备操作正在运行，请完成后再开始 DLL 读取。');
    account=String(value || nativeStatus?.config?.native_account || nativeStatus?.config?.account || account || '默认账号').trim();
    if(!account)throw Error('当前账号标签为空，请先设置本机账号标签。');
    const profile=(nativeStatus?.account_profiles || []).find(row=>row.account===account);
    if(!profile?.uid && nativeStatus?.live_uid_check_available!==true)throw Error('请先手动绑定本次数据对应的游戏 UID。');
    accountPinned=true;mode='native';batch=null;message='';
    const token=nativeStatus.token;
    nativeStatus=await request('/inventory/start',{account});
    if(!nativeStatus.token)nativeStatus.token=token;
    paint();
    refresh();
    return nativeStatus;
  }
  function directoryControls(current,locked){
    const disabled=locked || directoryPending || !nativeStatus?'disabled':'';
    const feedback=directoryPending
      ?statusNotice(directoryPending==='detect'?'正在检测本机游戏目录…':'请选择游戏安装文件夹…','working')
      :directoryNotice?statusNotice(directoryNotice.text,directoryNotice.tone):'';
    return `<div class="game-directory">
      <label for="readGameDirectory">游戏程序目录</label>
      <div class="game-directory-row">
        <input class="vision-storage-path" id="readGameDirectory" value="${esc(directoryDraft ?? current)}" maxlength="1024" placeholder="粘贴游戏安装目录或 HTGame.exe 路径" aria-describedby="gameDirectoryResult" spellcheck="false" ${locked?'disabled':''} ${directoryPending?'readonly':''}>
        <button type="button" class="ghost-button" data-directory="detect" ${disabled}>检测游戏目录</button>
        <button type="button" class="ghost-button" data-directory="browse" ${disabled}>浏览…</button>
      </div>
      <div id="gameDirectoryResult">${feedback}${!directoryPending && directoryChoices.length?`<div class="game-directory-choices" role="group" aria-label="可选游戏目录">${directoryChoices.map((path,index)=>`<button type="button" data-directory="choose" data-index="${index}" ${disabled}>${esc(path)}</button>`).join('')}</div>`:''}</div>
    </div>`;
  }
  function selectDirectory(path){
    directoryDraft=path;
    directoryChoices=[];
    directoryNotice={tone:'success',text:'已找到 HTGame.exe，游戏目录已填入。'};
  }
  function syncDirectoryCheck(panel){
    const input=panel.querySelector('#readGameDirectory');
    if(!input)return;
    const checked=nativeStatus?.components;
    const key=value=>String(value || '').trim().replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase();
    const changed=!!checked?.files && key(input.value)!==key(checked.game_directory);
    panel.querySelector('#gameDirectoryCheck').hidden=changed || !!componentPending;
    if(changed && message && message===checked.message){
      message='';
      panel.querySelector('[data-native="start"]')?.parentElement.querySelector('.inventory-status')?.remove();
    }
    if(directoryPending || componentPending)panel.querySelectorAll('#readComponents [data-native]').forEach(button=>{button.disabled=true;});
    if(componentPending)panel.querySelectorAll('[data-native="start"],#nativeRiskMode,#visionMode').forEach(control=>{control.disabled=true;});
  }
  async function findDirectory(button){
    if(button.disabled || directoryPending)return;
    const action=button.dataset.directory;
    if(action==='choose'){
      const path=directoryChoices[Number(button.dataset.index)];
      if(path)selectDirectory(path);
      paint();return;
    }
    const directory=root().querySelector('#readGameDirectory').value.trim();
    directoryPending=action;paint();
    try{
      const result=await request('/inventory/game-directory/'+action,action==='browse'?{}:{directory});
      if(result.cancelled)return;
      directoryChoices=result.directories || [];
      if(directoryChoices.length===1)selectDirectory(directoryChoices[0]);
      else if(directoryChoices.length>1)directoryNotice={tone:'info',text:'找到多份游戏，请选择要使用的目录。'};
      else directoryNotice={tone:'warning',text:action==='browse'?'所选文件夹内未找到 HTGame.exe，请选择游戏安装目录或 Win64 文件夹。':'未找到 HTGame.exe。请点击「浏览」选择游戏安装目录，或粘贴路径后重新检测。'};
    }catch(error){
      directoryChoices=[];directoryNotice={tone:'error',text:error.message};
    }finally{
      directoryPending='';paint();
    }
  }
  function componentBadges(c){
    const host=c.host;
    const hostName={current:'当前版本',previous:'旧版',conflict:'其他文件',missing:'未部署'}[host?.state];
    const onDisk=hostName?stateBadge('游戏目录 d3d12.dll · '+hostName+(host.managed?' · 助手部署':''),
      host.state==='current'?'success':host.state==='missing'?'info':'warning'):'';
    const runtime=(c.runtime_libraries || []).map(row=>{
      const state=row.state || (row.present?'ok':'missing');
      const label={ok:'已核对',missing:'缺少',wrong_architecture:'架构不匹配',invalid:'文件无效',
        missing_exports:'缺少函数',older:'版本偏旧',unverified:'无法核验'}[state] || '未知';
      const where=row.source==='game'?'游戏目录':'系统';
      return stateBadge(`${where} · ${row.file}${row.version?' '+row.version:''} · ${label}`,
        state==='ok'?'success':['older','unverified'].includes(state)?'warning':'error');
    }).join('');
    return onDisk+runtime;
  }
  function componentFileBadge(row,host){
    if(row.file==='d3d12.dll' && host?.state==='previous')
      return stateBadge(host.managed?'助手部署的旧版，可移除':'旧版文件，未登记或未通过核对，将保留','warning');
    if(row.file==='d3d12.dll' && host?.state==='current' && !host.managed)
      return stateBadge('版本匹配，原有文件将保留','info');
    return stateBadge(({current:'匹配',missing:'未部署',conflict:'不同文件，保留'}[row.state]||row.state),
      row.state==='current'?'success':'warning');
  }
  function nativePane(){
    const job=nativeStatus?.job,running=!!job?.running,c=nativeStatus?.components;
    const selectedProfile=(nativeStatus?.account_profiles || []).find(row=>row.account===account);
    const hasBoundUid=!!selectedProfile?.uid;
    const autoUid=nativeStatus?.live_uid_check_available===true;
    const tone=message?undefined:running?'working':nativeTones[job?.outcome];
    const failures=message || running?[]:Object.entries(job?.domains || {}).filter(([,result])=>result.state==='error');
    const endpointLabel=c?.endpoint_scan_state==='error'?'枚举失败':c?.endpoint_scan_state==='unsupported'?'不支持':c?.endpoint_present?'已发现':'未发现';
    const endpointTone=c?.endpoint_scan_state==='error'?'error':c?.endpoint_present?'success':'warning';
    const moduleBadge=(label,state,missing='当前目录未加载')=>stateBadge(label+' · '+(state==='loaded'?'当前目录已加载':state==='not_loaded'?missing:'无法核对'),state==='loaded'?'success':state==='not_loaded'?'warning':'info');
    const readStatus=message || job?.message || (hasBoundUid?'':(autoUid?'读取时会自动识别当前游戏 UID，并核对或建立本机账号资料。':'请先手动绑定 UID。'));
    const uidValue=nativeUidDraft || '';
    const uidBlock=hasBoundUid?''
      : autoUid
        ? `<p class="inventory-hint" data-auto-uid>自动识别游戏 UID 已启用：点击“读取所有数据”时会自动读取当前登录账号的 UID 并匹配或建立本机账号资料。</p>`
        : `<div class="inventory-native-uid-binding"><label>当前游戏 UID<input id="nativeUid" inputmode="numeric" maxlength="20" value="${esc(uidValue)}" placeholder="手动输入 8–20 位数字" ${running?'disabled':''}></label><button class="ghost-button" type="button" data-native="bind-uid" ${running || !nativeStatus?'disabled':''}>绑定 UID</button></div><p class="inventory-hint">请填写游戏中显示的 UID。绑定仅写入本机账号索引。</p>`;
    return `<section class="inventory-connect"><div class="inventory-native-head"><h2>DLL 原生读取</h2><label class="inventory-risk-toggle"><input id="nativeRiskMode" type="checkbox" role="switch" ${isRiskModeEnabled()?'checked':''} ${running || nativeStatus?.native_operation || nativeStatus?.equipment_job?.running || !riskAcknowledged || !nativeStatus?'disabled':''}>启用风险模式</label></div><p>${c?.core_version?'内置 Core '+esc(c.core_version)+'。':''}读取装备、角色养成、物品材料、当前队伍与环境，结果保存到背包数据。</p><p id="nativeRiskModeHint">${isRiskModeEnabled()?'风险模式已启用，仅本次程序运行有效。':'风险模式默认关闭。启用后才可部署组件或使用 DLL 读取。'}</p>
      ${uidBlock}
      <div class="inventory-actions"><button class="primary-button" data-native="start" ${running || !nativeStatus || !isRiskModeEnabled() || (!hasBoundUid && !autoUid)?'disabled':''}>${running?'读取中…':'读取所有数据'}</button>${running?'<button class="ghost-button" data-native="cancel">取消读取</button>':''}${readStatus?statusNotice(readStatus,tone):''}</div>
      ${(running || job?.account===account) && Number.isSafeInteger(job?.elapsed_seconds)?`<p class="inventory-progress-label" data-native-progress>${esc(readProgress(job))}</p>`:''}
      ${failures.length?`<details id="nativeReadFailures" class="inventory-metadata"><summary>查看失败原因（${failures.length} 类）</summary><pre>${failures.map(([kind,result])=>esc(nativeDomains[kind] || kind)+' · '+esc(result.error || '未提供具体原因')).join('\n')}</pre></details>`:''}
      <div id="readComponents" class="inventory-component-setup"><h3>环境检测与组件部署</h3><p>首次使用请先退出游戏，选择目录并检测环境。部署后使用原启动器进入游戏。</p>
      <p>部署后游戏闪退时，请退出游戏并移除助手部署的组件，再用原启动器测试。移除无需开启风险模式，关闭风险模式不会移除文件。</p>
      ${directoryControls(c?.game_directory,running || componentPending || nativeStatus?.equipment_job?.running || nativeStatus?.native_operation)}
      <div class="inventory-actions"><button class="ghost-button" data-native="check" ${running || !nativeStatus?'disabled':''}>检测环境</button><button class="ghost-button" data-native="deploy" ${running || !nativeStatus || !isRiskModeEnabled()?'disabled':''}>一键部署组件</button><button class="ghost-button" data-native="remove" ${running || !nativeStatus?'disabled':''}>移除助手部署的组件</button></div>
      ${componentPending?statusNotice(({check:'正在核对组件与近期崩溃记录…',deploy:'正在检查运行库并部署组件…',remove:'正在移除助手部署的组件…'})[componentPending],'working'):''}
      <div id="gameDirectoryCheck">${statusNotice(c?.message || '检测后显示组件与游戏连接情况。',c?stateTone(c.message):'info')}
      ${c?.files?`<div class="inventory-state-list" aria-label="组件环境状态">
        ${stateBadge('内置组件 · '+(c.bundle_ready?'校验通过':'不完整'),c.bundle_ready?'success':'error')}
        ${c.files.length?stateBadge('游戏部署 · '+(c.deployment_ready?'文件匹配':c.files.every(r=>r.state==='missing')?'未部署':'尚未完整匹配'),c.deployment_ready?'success':c.host?.state==='missing'?'info':'warning'):''}
        ${stateBadge('游戏进程 · '+(c.game_running?'运行中':'未运行'),c.game_running?'success':'info')}
        ${c.game_running?stateBadge('游戏路径 · '+(c.game_path_matches_process===true?'一致':c.game_path_matches_process===false?'不一致':'无法核对'),c.game_path_matches_process===true?'success':c.game_path_matches_process===false?'warning':'info'):''}
        ${['loaded','not_loaded'].includes(c.modules?.host_state)?moduleBadge('组件宿主',c.modules.host_state)+moduleBadge('采集插件',c.modules.capture_state,'未检测到'):''}
        ${c.game_running?stateBadge('原生端点 · '+endpointLabel,endpointTone):''}${componentBadges(c)}
      </div>${c.files.length?`<details id="componentFileAudit" class="inventory-metadata" ${componentFilesOpen?'open':''}><summary>组件文件核对明细</summary><ul class="inventory-component-files">${c.files.map(row=>`<li><span>${esc(row.file)}</span>${componentFileBadge(row,c.host)}</li>`).join('')}</ul></details>`:''}
      ${c.issues?.length?statusNotice(c.issues.join(' '),'warning'):''}`:''}
      </div><p>运行组件已内置。检测缺少 VC++ x64 运行库时，可安装 <a href="https://aka.ms/vc14/vc_redist.x64.exe" target="_blank" rel="noopener">Microsoft官方运行库</a> 后重新检测。</p></div></section>`;
  }
  function visionPane(){
    const running=!!status?.job.running,records=batch?.records || [],images=batch?.images || [];
    const manualUid=uidDraft ?? '';
    const pending=images.filter(x=>x.pending || x.error==='采集或识别未完成'),failures=images.filter(x=>x.error && !pending.includes(x));
    const recordCount=batch?.compact?batch.record_count:records.length;
    const failureCount=batch?.compact?batch.failure_count:failures.length;
    const pendingCount=batch?.compact?batch.pending_count:pending.length;
    const pages=Math.max(1,Math.ceil(images.length/50));page=Math.min(page,pages-1);
    return `<section class="inventory-connect"><h2>${methods[mode]}</h2>
      ${mode!=='native'?`<label class="vision-account-uid">截图数据所属游戏 UID<input id="visionUid" inputmode="numeric" maxlength="20" value="${esc(manualUid)}" placeholder="手动输入 8–20 位数字" ${running?'disabled':''}></label><p>截图识别不会读取游戏账号身份；每次新建扫描都要手动确认 UID，批次会保存在该 UID 的账号资料下。</p>`:''}
      ${mode==='offline'?`<div class="inventory-actions"><label>截图 <input id="visionFiles" type="file" accept="image/*" multiple ${running?'disabled':''}></label><label>截图文件夹 <input id="visionFolder" type="file" accept="image/*" webkitdirectory multiple ${running?'disabled':''}></label></div><p id="readFileCount">已选择 ${selectedFiles.length} 张图片</p>`:`<div class="inventory-settings"><label>当前筛选列表的装备数量<input id="visionCount" type="number" min="1" max="2000" value="${esc(countDraft)}" placeholder="全量扫描需填写；NEW无需填写" ${running || mode==='new'?'disabled':''}></label></div><p>打开游戏装备背包。开始后请在3秒内切回游戏。F8停止采集，已截图继续识别；鼠标移到屏幕左上角也可停止鼠标采集。${mode==='gamepad'?'手柄方式需要本机已有虚拟手柄驱动。':''}</p>`}
      <p>每次扫描独立保存截图。识别结果自动进入背包数据，未显示的状态保持未知。</p>
      <div class="inventory-actions"><button class="primary-button" data-vision="start" ${running || !status?'disabled':''}>${running?'处理中…':'开始识别 / 扫描'}</button>${running?`${status.job.capture_running?`<button class="ghost-button" data-vision="stop-capture" ${status.job.capture_stopping?'disabled':''}>停止采集（F8）</button>`:''}<button class="ghost-button" data-vision="cancel">停止全部</button>`:''}${statusNotice(message || status?.job.message || '正在检查桌面服务…')}</div><p class="inventory-progress-label">已处理 ${status?.job.processed || 0} / ${status?.job.total || 0} 张</p>${running?`<progress class="inventory-progress" value="${status?.job.processed||0}" max="${Math.max(1,status?.job.total||1)}" aria-label="扫描处理进度"></progress>`:''}</section>
      <section class="inventory-browser"><div class="inventory-browser-head"><h2>扫描结果</h2><button class="ghost-button" data-vision="retry" ${running || !batch || !images.some(x=>x.error)?'disabled':''}>${pending.length?'继续识别 / 重试':'重试失败图片'}</button></div><div class="inventory-state-list inventory-result-states">${stateBadge('已识别 '+recordCount+' 件',recordCount?'success':'info')}${failureCount?stateBadge(failureCount+' 张识别失败','error'):stateBadge('没有识别失败','success')}${pendingCount?stateBadge(pendingCount+' 张待识别','warning'):''}</div>
      <div class="inventory-actions"><button class="ghost-button" data-vision="backpack" ${batch?'':'disabled'}>查看背包结果</button><button class="ghost-button" data-vision="export" ${batch&&!running?'':'disabled'}>导出识别批次</button></div>
      ${batch?`<p class="inventory-hint">${esc(batch.account)} · ${esc(batch.saved_at)} · ${stateBadge(batch.complete?'当前列表采集与识别完成':'部分观测；未识别内容保持未知',batch.complete?'success':'warning')}</p>${batch.storage?`<label class="inventory-hint">本批次截图文件夹<input class="vision-storage-path" aria-label="本批次截图文件夹" readonly value="${esc(batch.storage.images_directory)}"></label><button class="ghost-button" data-vision="open-folder" ${status?.job.capture_running?'disabled':''}>打开截图文件夹</button>`:''}${batch.capture_error?statusNotice('采集未完成：'+batch.capture_error+'。已保存图片可继续识别。','warning'):''}`:''}
      ${running?'<p class="inventory-hint">采集期间仅更新进度；结束后可查看完整图片与识别诊断。</p>':''}<details class="inventory-metadata"><summary>图片、原文与识别诊断（${images.length}张）</summary>${images.slice(page*50,(page+1)*50).map(image=>`<details class="inventory-record"><summary>${esc(image.file)} · ${stateBadge(image.pending?'等待处理':image.error || '已识别',image.pending?'warning':image.error?'error':'success')}${image.role?.role_name?' · 角色 '+esc(image.role.role_name):''}</summary>${document.body.classList.contains('guide-demo')?'<p>示例位置 · 实际扫描后这里会展示本机原图。</p>':`<img class="vision-evidence" loading="lazy" alt="本机识别原图" src="/vision/image?account=${encodeURIComponent(batch.account)}&id=${batch.id}&name=${encodeURIComponent(image.file)}">`}<pre>${esc(JSON.stringify({role:image.role,state_candidate:image.state_candidate,lines:image.lines,error:image.error},null,2))}</pre></details>`).join('')}</details>
      <div class="inventory-pagination"><button class="ghost-button" data-vision="previous" ${page===0?'disabled':''}>上一页</button><span>${page+1} / ${pages} · 每页50张</span><button class="ghost-button" data-vision="next" ${page+1>=pages?'disabled':''}>下一页</button></div></section>
      <details class="inventory-browser"><summary>历史扫描与失败图片重试</summary><div class="inventory-actions"><button class="ghost-button" data-vision="history" ${running?'disabled':''}>查看此账号历史</button>${history.map(item=>`<button class="ghost-button" data-vision="load" data-id="${item.id}">${esc(item.saved_at)} · ${esc(methods[item.mode] || item.mode)}</button>`).join('') || '<p>暂无历史批次</p>'}</div></details>`;
  }
  function paint(){
    const panel=root();if(!panel)return;
    const running=!!status?.job.running || !!nativeStatus?.job.running;
    panel.innerHTML=`<div class="inventory-heading"><div><span class="inventory-eyebrow">采集与同步</span><h1>读取数据</h1><p>选择采集方式，读取结果保存到对应账号的背包数据。</p></div><button class="ghost-button" data-vision="backpack">查看背包数据</button></div>
      <section class="inventory-connect"><div class="inventory-settings"><label>采集方式<select id="visionMode" ${running?'disabled':''}>${Object.entries(methods).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label><label>本机账号标签<input id="visionAccount" maxlength="80" value="${esc(account)}" ${running?'disabled':''}></label></div><p>原生读取通过游戏内的 DLL 采集数据。查看已保存的数据无需再次采集。</p></section>
      ${mode==='native'?nativePane():visionPane()}`;
    const legacyAccountLabel=panel.querySelector('#visionAccount')?.closest('label');
    if(legacyAccountLabel){
      const profiles=nativeStatus?.account_profiles||[];
      const selected=profiles.find(profile=>profile.account===account);
      const autoUid=nativeStatus?.live_uid_check_available===true;
      const picker=document.createElement('label');picker.className='vision-account-picker';picker.innerHTML=`账号资料<select id="visionAccountSelect" ${running?'disabled':''}>${profiles.map(profile=>`<option value="${esc(profile.account)}" ${profile.account===account?'selected':''}>${esc(profile.display_name)}</option>`).join('') || `<option value="${esc(account)}" disabled selected>${autoUid?'尚无 UID 资料，读取时会自动识别 UID':'尚无 UID 资料，请先在背包数据中绑定'}</option>`}</select><small>${selected?.uid?'当前 UID 资料用于原生读取和查看历史。':(autoUid?'读取时会自动识别当前游戏 UID 并建立或匹配资料。':'这是待绑定的旧资料，原生读取前必须手动绑定 UID。')}</small>`;
      legacyAccountLabel.replaceWith(picker);
    }
    panel.querySelector('#visionMode').value=mode;
    panel.querySelector('#nativeRiskMode')?.setAttribute('aria-describedby','nativeRiskModeHint');
    panel.querySelector('#nativeRiskMode')?.addEventListener('change',async event=>{
      const input=event.currentTarget;input.disabled=true;
      try{syncRiskState(await request('/inventory/risk-mode',{enabled:input.checked}));message='';}
      catch(error){message=error.message;}
      paint();
    });
    panel.querySelector('#componentFileAudit')?.addEventListener('toggle',event=>{componentFilesOpen=event.currentTarget.open;});
    for(const notice of panel.querySelectorAll('.inventory-status[role="status"]'))notice.dataset.tone=notice.dataset.tone||'info';
    panel.querySelector('#visionMode').onchange=event=>{mode=event.target.value;message='';paint();refresh();};
    panel.querySelector('#visionAccountSelect').onchange=async event=>{
      const selected=event.target.value;
      try{await request('/inventory/account/select',{account:selected});account=selected;accountPinned=true;uidDraft=null;nativeUidDraft=null;batch=null;window.dispatchEvent(new CustomEvent('keke-account-changed',{detail:{account:selected,source:'vision'}}));await refresh();}
      catch(error){message=error.message;paint();}
    };
    panel.querySelector('#visionUid')?.addEventListener('input',event=>{uidDraft=event.target.value;});
    panel.querySelector('#nativeUid')?.addEventListener('input',event=>{nativeUidDraft=event.target.value;});
    syncDirectoryCheck(panel);
    panel.querySelector('#readGameDirectory')?.addEventListener('input',event=>{
      directoryDraft=event.target.value;directoryChoices=[];directoryNotice=null;
      panel.querySelector('#gameDirectoryResult').replaceChildren();
      syncDirectoryCheck(panel);
    });
    panel.querySelector('#readGameDirectory')?.addEventListener('keydown',event=>{
      if(event.key==='Enter' && !event.isComposing)panel.querySelector('[data-directory="detect"]').click();
    });
    if(panel.querySelector('#visionCount'))panel.querySelector('#visionCount').oninput=event=>{countDraft=event.target.value;};
    for(const id of ['visionFiles','visionFolder'])if(panel.querySelector('#'+id))panel.querySelector('#'+id).onchange=event=>{selectedFileInputs[id]=Array.from(event.target.files);selectedFiles=Object.values(selectedFileInputs).flat().filter(file=>file.type.startsWith('image/'));panel.querySelector('#readFileCount').textContent='已选择 '+selectedFiles.length+' 张图片';};
    panel.onclick=async event=>{
      const directoryButton=event.target.closest('[data-directory]');
      if(directoryButton){await findDirectory(directoryButton);return;}
      const nativeButton=event.target.closest('[data-native]');
      if(nativeButton){
        if(nativeButton.disabled)return;
        nativeButton.disabled=true;const action=nativeButton.dataset.native;
        try{
          if(action==='bind-uid'){
            const uid=panel.querySelector('#nativeUid')?.value.trim() || '';
            if(!validUid(uid))throw Error('UID需为8–20位数字，且处于游戏 UID 范围内。');
            const result=await request('/inventory/account/bind',{account,uid,replace_existing:false});
            if(result.conflict)throw Error('该 UID 已绑定到其他账号资料，请先在背包数据页处理冲突。');
            if(result.uid_mismatch)throw Error('当前账号资料已有其他 UID，不能改绑。');
            nativeStatus.account_profiles=result.account_profiles;
            account=result.source?.account || account;nativeUidDraft=null;message='UID 已手动绑定。';paint();
          }else if(['check','deploy','remove'].includes(action)){
            if(componentPending || directoryPending)return;
            const game_directory=panel.querySelector('#readGameDirectory').value;
            componentPending=action;paint();
            try{
              const result=await request('/inventory/components/'+action,{game_directory});
              nativeStatus.components=result;
              directoryDraft=result.game_directory || game_directory;
              message=result.message;
            }finally{componentPending='';}
            paint();
          }else if(action==='start'){
            await startNativeRead(account);
          }else{
            nativeStatus=await request('/inventory/'+action,action==='cancel'?{}:{account:account.trim()});message='';paint();refresh();
          }
        }catch(error){message=error.message;paint();}
        return;
      }
      const button=event.target.closest('[data-vision]');if(!button)return;
      const action=button.dataset.vision;
      try{
        if(action==='backpack'){window.KekeInventory.openAccount(account.trim(),mode!=='native' && batch && batch.account===account.trim()?'ocr:'+batch.id:'auto');showUserRoute('inventory');return;}
        if(action==='previous' || action==='next'){page+=action==='next'?1:-1;paint();return;}
        if(action==='export'){
          const url=URL.createObjectURL(new Blob([JSON.stringify(batch,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='可可助手视觉识别批次.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
        }
        if(action==='cancel' || action==='stop-capture'){await api(action,{});message='';paint();await refresh();return;}
        if(action==='open-folder'){await api('open-folder',{account:batch.account,id:batch.id});return;}
        account=account.trim();accountPinned=true;
        if(action==='history'){batch=null;page=0;message='';await refresh();paint();return;}
        if(action==='load'){page=0;batch=await api('batch?account='+encodeURIComponent(account)+'&id='+button.dataset.id);message='';paint();return;}
        button.disabled=true;message='正在准备图片…';
        const payload={mode:action==='retry'?'retry':mode,account,count:Number(countDraft),id:action==='retry'?batch.id:undefined};
        if(action==='retry'){
          const profile=(nativeStatus?.account_profiles||[]).find(row=>row.account===account);
          payload.account_uid=batch?.account_uid || profile?.uid;
          if(!payload.account_uid)throw Error('旧扫描批次仍未绑定 UID，请先在背包数据中确认账号归属。');
        }else if(mode!=='native'){
          payload.account_uid=panel.querySelector('#visionUid')?.value.trim()||'';
          if(!validUid(payload.account_uid))throw Error('请手动输入有效游戏 UID：8–20 位数字，并处于游戏 UID 范围内。');
        }
        if(mode==='offline' && action==='start'){
          if(!selectedFiles.length)throw Error('请选择截图或截图文件夹');
          if(selectedFiles.reduce((sum,file)=>sum+file.size,0)>64*1024*1024)throw Error('每批最多64MB，请分批导入');
          payload.files=await Promise.all(selectedFiles.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve({data:String(reader.result).split(',')[1]});reader.readAsDataURL(file);})));
        }
        page=0;status={...await api('start',payload),token:status.token};batch=status.batch;account=batch?.account||status.job?.account||account;uidDraft=null;nativeUidDraft=null;message='';paint();await refresh();
      }catch(error){message=error.message;const target=panel.querySelector('[role="status"]');if(target){updateNotice(target,message);}button.disabled=false;}
    };
  }
  window.addEventListener('keke-source-deleted',event=>{
    const removed=event.detail;if(removed.account!==account)return;
    if(removed.source==='ocr:'+batch?.id)batch=null;
    history=history.filter(item=>'ocr:'+item.id!==removed.source);
  });
  window.addEventListener('keke-account-changed',event=>{
    if(!event.detail?.account)return;
    account=event.detail.account;accountPinned=true;batch=null;uidDraft=null;nativeUidDraft=null;page=0;
    if(!root()?.hidden)refresh();
  });
  window.addEventListener('keke-account-deleted',event=>{
    if(event.detail?.account!==account)return;
    account='默认账号';accountPinned=false;batch=null;history=[];requestedBatch=null;uidDraft=null;nativeUidDraft=null;page=0;
    nativeStatus=null;status=null;
  });
  return {openAccount(value,options={}){account=value || '默认账号';accountPinned=true;mode=options.method || 'native';requestedBatch=options.batchId || null;batch=null;nativeUidDraft=null;page=0;message='';selectedFiles=[];selectedFileInputs={};},
    startNativeRead,
    isRiskModeEnabled,syncRiskState,
    renderPreview(example){
      if (!document.body.classList.contains('guide-demo')) return;
      ({mode, nativeStatus, status, account, uidDraft, countDraft, batch, history, directoryDraft, directoryChoices} = example);
      riskAcknowledged = riskEnabled = example.riskEnabled;
      paint();
    },
    render(){paint();refresh().then(showRiskNotice);}};
})();
