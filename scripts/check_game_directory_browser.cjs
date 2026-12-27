// Exercise the actual collection panel with disposable data and no desktop/game access.
const { chromium } = require('../desktop/node_modules/playwright');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1380,height:900}});
    page.setDefaultTimeout(5000);
    const errors = [], calls = [], replies = [];
    let bound = true;
    const first = 'D:\\Neverness To Everness\\Client\\WindowsNoEditor\\HT\\Binaries\\Win64';
    const second = 'E:\\游戏 & 工具\\异环\\Client\\WindowsNoEditor\\HT\\Binaries\\Win64';
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
      const req = route.request(), pathname = new URL(req.url()).pathname;
      if (pathname === '/') return route.fulfill({contentType:'text/html', body:
        '<!doctype html><meta charset="utf-8"><body class="desktop-mode"><main style="width:min(calc(100% - 104px),1020px);margin:auto"><div id="userVisionRoute"></div></main></body>'});
      if (pathname === '/inventory/status') return route.fulfill({json:{
        token:'test',native_risk:{acknowledged:true,enabled:false},job:{running:false},
        config:{account:'测试'},components:{game_directory:'',core_version:'0.4.8',files:[],message:'上一次检测结果'},
        account_profiles:[{account:'测试',display_name:bound?'测试账号 · UID 12345678':'未绑定资料',uid:bound?'12345678':null}]
      }});
      if (pathname === '/vision/status') return route.fulfill({json:{token:'test',job:{running:false}}});
      if (pathname.startsWith('/inventory/game-directory/') || pathname.startsWith('/inventory/components/')) {
        calls.push([pathname,req.postDataJSON(),req.headers()['x-keke-inventory']]);
        const item = replies.shift();
        if (!item) throw Error('unexpected directory request');
        return route.fulfill({status:item.error ? 400 : 200,json:item});
      }
      if (req.method() === 'POST') errors.push('Unexpected POST ' + pathname);
      return route.abort();
    });
    await page.goto('http://127.0.0.1:8767/');
    for (const name of ['styles.css','desktop/desktop.css']) await page.addStyleTag({path:path.join(root,name)});
    await page.addScriptTag({path:path.join(root,'view.js')});
    await page.addScriptTag({path:path.join(root,'vision_scan.js')});
    await page.evaluate(() => window.KekeVision.render());
    const panel = page.locator('#userVisionRoute'), field = panel.locator('#readGameDirectory');
    const detect = panel.getByRole('button',{name:'检测游戏目录'}), browse = panel.locator('[data-directory="browse"]');
    const notice = panel.locator('#gameDirectoryResult');
    await page.waitForFunction(() => !document.querySelector('[data-directory=detect]').disabled);
    assert.equal(await panel.locator('#nativeUid').count(),0);
    assert.equal(await panel.locator('.inventory-connect').last().getByText(/UID|12345678/).count(),0);
    assert.ok(await panel.getByText('上一次检测结果').isVisible());
    assert.equal(await panel.locator('#visionAccountSelect').inputValue(),'测试');
    assert.equal(await panel.locator('#nativeRiskMode').isChecked(),false);
    replies.push({directories:[first]});
    await detect.click();
    await notice.getByText(/已找到/).waitFor();
    assert.equal(await field.inputValue(),first);
    assert.ok(await panel.getByText('上一次检测结果').isHidden());
    assert.deepEqual(calls[0],['/inventory/game-directory/detect',{directory:''},'test']);
    if (process.argv[2]) await panel.locator('.inventory-connect').last().screenshot({path:process.argv[2]});
    for (const width of [1380,960,670,440]) {
      await page.setViewportSize({width,height:900});
      const metrics = await panel.locator('.game-directory-row').evaluate(row => ({
        fits:row.scrollWidth <= row.clientWidth + 1, visible:[...row.children].every(el => el.offsetWidth>0),
        oneLine:row.firstElementChild.offsetTop === row.lastElementChild.offsetTop
      }));
      assert.ok(metrics.fits && metrics.visible,'directory controls fit at ' + width);
      if (width >= 960) assert.ok(metrics.oneLine);
    }
    await page.setViewportSize({width:960,height:780});
    replies.push({directories:[first,second]});
    await detect.click();
    await notice.getByText(/多份/).waitFor();
    assert.equal(await field.inputValue(), first);
    await notice.getByRole('button',{name:second}).click();
    assert.equal(await field.inputValue(),second);
    replies.push({cancelled:true});
    await browse.click();
    await page.waitForFunction(() => !document.querySelector('[data-directory=browse]').disabled);
    assert.equal(await field.inputValue(),second);
    await field.fill('C:\\自选文件夹');
    assert.equal(await notice.textContent(),'');
    replies.push({directories:[]});
    await field.press('Enter');
    await notice.getByText(/未找到/).waitFor();
    assert.equal(await field.inputValue(),'C:\\自选文件夹');
    assert.deepEqual(calls.at(-1)[1],{directory:'C:\\自选文件夹'});
    replies.push({error:'无法打开文件夹选择窗口，请直接粘贴游戏路径。'});
    await browse.click();
    await notice.getByText(/无法打开/).waitFor();
    assert.equal(await field.inputValue(),'C:\\自选文件夹');
    replies.push({directories:[first]});
    await browse.click();
    await notice.getByText(/已找到/).waitFor();
    assert.equal(await field.inputValue(),first);
    assert.deepEqual(calls.at(-1),['/inventory/game-directory/browse',{},'test']);
    assert.equal(await panel.locator('#nativeRiskMode').isChecked(),false);
    assert.equal(await panel.locator('[data-native="deploy"]').isDisabled(),true);
    bound = false;
    await page.evaluate(() => { document.activeElement.blur(); window.KekeVision.render(); });
    await panel.locator('#nativeUid').waitFor();
    assert.equal(await panel.locator('#nativeUid').inputValue(),'');
    assert.ok(await panel.getByRole('button',{name:'绑定 UID'}).isVisible());
    assert.equal(await field.inputValue(),first);
    const result = panel.locator('#gameDirectoryCheck');
    const check = panel.locator('[data-native=check]'), remove = panel.locator('[data-native=remove]');
    const detected = {game_directory:first,core_version:'0.4.8',bundle_ready:true,game_running:false,
      host:{state:'previous',managed:true,possible_crashes:6},files:[{file:'d3d12.dll',state:'conflict'}],
      runtime_libraries:[{file:'msvcp140.dll',source:'game',version:'14.32.31326.0',state:'older'},
        {file:'msvcp140_atomic_wait.dll',source:'system',present:false,state:'missing'}],
      message:'近期有涉及 d3d12.dll 的游戏崩溃。请先移除助手部署的组件。',issues:['运行库缺少函数，请核对。']};
    replies.push(detected);
    await field.fill(first+'\\HTGame.exe');
    await check.click();
    await result.getByText(/近期有涉及/).waitFor();
    assert.equal(await field.inputValue(),first);
    assert.deepEqual(calls.at(-1),['/inventory/components/check',{game_directory:first+'\\HTGame.exe'},'test']);
    assert.equal(await result.getByText(/d3d12.dll · 旧版 · 助手部署/).getAttribute('data-tone'),'warning');
    assert.equal(await result.getByText(/游戏目录 · msvcp140.dll .*版本偏旧/).getAttribute('data-tone'),'warning');
    assert.equal(await result.getByText(/msvcp140_atomic_wait.dll · 缺少/).getAttribute('data-tone'),'error');
    assert.equal(await panel.locator('[data-native=deploy]').isDisabled(),true);
    assert.equal(await remove.isEnabled(),true);
    await result.locator('#componentFileAudit summary').click();
    assert.ok(await result.getByText('助手部署的旧版，可移除').isVisible());
    assert.equal(await result.getByText('不同文件，保留').count(),0);
    for (const width of [960,440]) {
      await page.setViewportSize({width,height:780});
      assert.ok(await result.evaluate(node=>node.scrollWidth <= node.clientWidth+1),'compatibility result fits '+width);
    }
    await page.setViewportSize({width:960,height:780});
    if (process.argv[3]) await panel.locator('#readComponents').screenshot({path:process.argv[3]});
    replies.push({...detected,host:{state:'missing',managed:false},files:[{file:'d3d12.dll',state:'missing'}],
      message:'已移除助手新增的组件，请先使用原启动器测试。'});
    await remove.click();
    await result.getByText(/已移除助手/).waitFor();
    assert.deepEqual(calls.at(-1),['/inventory/components/remove',{game_directory:first},'test']);
    assert.equal(await result.getByText(/游戏目录 d3d12.dll · 未部署/).count(),1);
    assert.equal(await panel.locator('#nativeRiskMode').isChecked(),false);
    replies.push({...detected,host:{state:'unknown',managed:false},
      message:'已处理助手登记的文件。未核实为助手新增，已保留。请核对文件来源。'});
    await remove.click();
    await result.getByText(/未核实为助手新增，已保留/).waitFor();
    assert.equal(await result.getByText(/已移除助手/).count(),0);
    assert.equal(await panel.locator('#nativeRiskMode').isChecked(),false);
    await field.fill(second);
    assert.equal(await result.isHidden(),true);
    assert.equal(replies.length,0);
    assert.deepEqual(errors,[]);
    console.log('PASS: directory picker, 4 widths, runtime warnings, old host recovery with risk mode off');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode=1; });
