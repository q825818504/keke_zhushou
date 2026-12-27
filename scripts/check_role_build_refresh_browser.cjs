const assert=require('node:assert/strict');

require('./public_page.cjs').check(async({page,errors,open})=>{
  await page.addInitScript(()=>{
   window.__equipmentInspectPosts=0;
   window.__fullNativeReads=0;
   const original=window.fetch.bind(window);
   window.fetch=(input,init)=>{
    const url=typeof input==='string'?input:input.url;
    if(url.includes('/inventory/equipment/inspect')&&init?.method==='POST')window.__equipmentInspectPosts++;
    if(url.includes('/inventory/start')&&init?.method==='POST')window.__fullNativeReads++;
    return original(input,init);
   };
  });
  await open();
  await page.route('**/inventory/status', async request=>{
    const response=await request.fetch();
    const value=await response.json();
    // Manual-bound UID runtime: the process cannot verify the login UID, yet
    // the saved plan's one-click auto equip must stay available.
    value.live_uid_check_available=false;
    await request.fulfill({response,json:value});
  });
  await page.locator('[data-user-route="role-build-plus"]').click();
  const panel=page.locator('#userRoleBuildPlusRoute');
  await panel.locator('[data-role-build-tab="game"]').waitFor();
  await panel.locator('[data-role-build-tab="game"]').click();
  await panel.locator('[data-cassette-score-role="1003"]').waitFor();
  await panel.locator('[data-cassette-score-role="1003"]').click();
  assert.equal(await panel.locator('.rb-manual-note, .rb-checklist, [data-plan-check]').count(),0,'manual checklist must not replace auto equip');
  await panel.locator('[data-build-equip]').waitFor();
  await panel.locator('[data-build-unequip]').waitFor();
  await panel.locator('[data-build-equip]').click();
  await panel.locator('[data-build-execute]').waitFor();
  await panel.locator('[data-build-execute]').click();
  await page.waitForFunction(()=>document.querySelector('#userRoleBuildPlusRoute .rb-operation-status')?.textContent.includes('装配完成'),null,{timeout:20000});
  await panel.locator('[data-role-build-tab="calculate"]').click();
  await page.waitForFunction(()=>{
   const text=document.querySelector('#userRoleBuildPlusRoute .rb-current-gear')?.textContent||'';
   return text.includes('测试装备 3')&&text.includes('测试装备 4')&&text.includes('测试装备 9')&&text.includes('当前驱动 6 块');
  },null,{timeout:10000});
  const final=await page.evaluate(async()=>({status:await(await fetch('/inventory/status')).json(),inspectPosts:window.__equipmentInspectPosts,fullReads:window.__fullNativeReads}));
  assert.equal(final.status.fixture_locked_completion_seen,true,'fixture did not expose the completed-but-locked window');
  assert.equal(final.status.native_operation,null);
  assert.equal(final.status.equipment_job.state,'verified');
  assert.ok(final.inspectPosts>=2,'expected initial inspect and post-equip refresh');
  assert.equal(final.fullReads,0,'post-equip sync must not launch a full five-domain native read');
  assert.deepEqual(errors,[]);
  console.log('Role-build refresh browser passed: saved scheme auto-equip, locked completion wait, fresh current gear after returning to calculation, no full inventory scan.');
}, {fixture:"check_role_build_refresh_browser_server.py",height:1000});
