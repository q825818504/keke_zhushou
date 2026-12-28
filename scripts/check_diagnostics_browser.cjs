const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const qa=fs.mkdtempSync(path.join(os.tmpdir(),'keke-support-'));
require('./public_page.cjs').check(async({page,open})=>{
  await open();
  await page.locator('#diagnosticsButton').click();
  const dialog=page.locator('#diagnosticsDialog');
  await dialog.locator('pre').getByText(/系统崩溃记录/).waitFor();
  assert.deepEqual(await dialog.locator('button').allTextContents(),['刷新记录','导出诊断包','关闭']);
  let sent=0;
  await page.route('**/diagnostics/export',async route=>{
    sent++;
    assert.deepEqual(route.request().postDataJSON(),{consent:true});
    await route.fulfill({json:{file:'测试报告.zip'}});
  });
  const button=dialog.locator('[data-action=export]');
  page.once('dialog',d=>d.dismiss());
  await button.click();
  assert.equal(sent,0);
  page.once('dialog',d=>d.accept());
  await button.click();
  await dialog.getByText(/已导出.*测试报告.zip/).waitFor();
  assert.equal(sent,1);
  await dialog.locator('[data-action=close]').click();
  console.log('PASS single export, cancellation, confirmation and completion.');
},{env:{LOCALAPPDATA:qa,ProgramData:qa},timeout:10000});
