// Run after prepare_public.py. Exercise the real local HTTP gate with no game or personal data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {chromium} = require('../desktop/node_modules/playwright');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(root,'build','guide-test-'));
const captures = path.join(root,'artifacts','user-guide');
fs.mkdirSync(captures,{recursive:true});

async function run() {
  const server = spawn(path.join(root,'.venv-ocr/Scripts/python.exe'), ['-B','-u','-c',`
from types import SimpleNamespace
from pathlib import Path
import sys
sys.path.insert(0,'desktop')
from runtime import public_server
inventory = SimpleNamespace(status=lambda: {'job':{}, 'config':{}})
server = public_server(Path('build/desktop/public'), 0, inventory=inventory, guide_required=True)
print(server.server_port)
server.serve_forever()
`], {cwd:root, windowsHide:true, env:{...process.env, LOCALAPPDATA:profile}});
  let browser;
  try {
    server.stderr.pipe(process.stderr);
    const port = await new Promise((resolve,reject) => {
      server.stdout.once('data',data => resolve(Number(data)));
      server.once('error',reject);
      server.once('exit',code => reject(Error('Guide fixture stopped: '+code)));
    });
    browser = await chromium.launch({channel:'chrome', headless:true});
    const page = await browser.newPage({viewport:{width:960,height:680}});
    page.setDefaultTimeout(7500);
    const errors = [], requests = [];
    page.on('pageerror',error => errors.push(error.message));
    page.on('console',msg => { if (msg.type()==='warning') errors.push(msg.text()); });
    page.on('request',req => {
      const url = new URL(req.url());
      if (req.method()==='POST' || ['fetch','xhr'].includes(req.resourceType())) requests.push(url.pathname);
    });
    const shot = name => page.screenshot({path:path.join(captures,name+'.png')});
    const guide = page.locator('#userGuideDialog[open]');
    const next = guide.locator('.guide-card .guide-primary');
    const spot = guide.locator('.guide-spot');
    const progress = () => guide.locator('progress').evaluate(el => el.value);
    const entry = page.locator('#userGuideButton');
    await page.goto('http://127.0.0.1:'+port+'/index.html?desktop=user');
    await next.waitFor();
    const total = await guide.locator('progress').evaluate(el => el.max);
    assert.equal(await progress(),1);
    assert.equal(await guide.locator('.guide-menu:visible,.guide-close:visible,.guide-index:visible').count(),0);
    assert.equal(await page.locator('#releaseNotesDialog[open]').count(),0);
    for (let i=0; i<4; i++) {
      await page.keyboard.press('Escape');
      await page.mouse.click(2,2);
    }
    await page.keyboard.press('Control+9');
    await page.mouse.click(920,660);
    assert.equal(await progress(),1);
    assert.equal(await page.evaluate(()=>userActiveRoute),'team');
    await spot.click();
    await spot.click();
    assert.equal(await progress(),3);
    await shot('first-install');
    await page.reload();
    await next.waitFor();
    assert.equal(await progress(),3);
    await guide.locator('.guide-back').click();
    await guide.locator('.guide-back').click();
    assert.equal(await progress(),1);

    const routes = new Set();
    async function checkStep(n) {
      const state = await page.evaluate(() => {
        const doc = document.querySelector('#userGuideDialog iframe').contentDocument;
        const box = document.querySelector('.guide-spot').getBoundingClientRect();
        const card = document.querySelector('.guide-card').getBoundingClientRect();
        const inside = rect => rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
        return {
          route:doc.querySelector('[data-user-route-panel]:not([hidden])').dataset.userRoutePanel,
          fallback:!!document.querySelector('.guide-example-error:not([hidden])'),
          inside:inside(box) && inside(card),
          separate:box.bottom<=card.top || box.top>=card.bottom || box.right<=card.left || box.left>=card.right,
          risk:!!doc.querySelector('#nativeRiskDialog'),
          modal:document.querySelectorAll('dialog[open]').length
        };
      });
      const step = 'step ' + n + ' ' + JSON.stringify(state);
      assert(state.inside && state.separate && !state.risk && state.modal===1, step);
      assert(!state.fallback,'Missing control, fell back to sidebar at '+step);
      routes.add(state.route);
    }
    for (let i=1; i<=total; i++) {
      assert.equal(await progress(),i);
      await checkStep(i);
      if (i===total) break;
      assert.equal(await next.textContent(),'下一步');
      await (i%2 ? spot : next).click();
    }
    assert.deepEqual([...routes].sort(),await page.locator('#userPrimaryNav [data-user-route]').evaluateAll(list=>list.map(b=>b.dataset.userRoute).sort()));
    assert.equal(await next.textContent(),'已阅读完毕');
    assert(await spot.isDisabled());
    await page.keyboard.press('Escape');
    await shot('confirmation');
    assert.equal(await progress(),total);
    assert.deepEqual(requests.filter(url=>!['/inventory/status','/release/status','/release/ready','/local-data-version'].includes(url)),[]);
    await page.route('**/release/guide-complete',route=>route.fulfill({status:500,json:{error:'写入失败，请重试'}}),{times:1});
    await next.click();
    await guide.getByText('写入失败，请重试').waitFor();
    assert.equal(await progress(),total);
    await next.click();
    await guide.waitFor({state:'hidden'});
    const marker = path.join(profile,'KekeAssistant','user-guide.json');
    assert.equal(JSON.parse(fs.readFileSync(marker,'utf8')).state,'complete');
    await page.locator('#releaseNotesDialog[open] button').click();
    await page.locator('#releaseNotesDialog[open]').waitFor({state:'hidden'});
    await page.reload();
    await entry.waitFor();
    assert.equal(await guide.count(),0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('keke-guide-progress')),null);
    await page.keyboard.press('Control+2');
    await page.locator('#userCharacterSearch').fill('真红');
    await page.setViewportSize({width:1380,height:900});
    await entry.click();
    await shot('chapters');
    await guide.locator('.guide-chapters button').filter({hasText:'角色配装 Ultra'}).click();
    await next.waitFor();
    await shot('ultra');
    await guide.locator('.guide-menu').click();
    await guide.locator('.guide-index .guide-primary').click();
    for (const viewport of [{width:1380,height:900},{width:768,height:544}]) {
      await page.setViewportSize(viewport);
      for (let i=1; i<=total; i++) {
        await checkStep(i);
        if (i===total) break;
        await next.click();
      }
      assert.equal(await next.textContent(),'结束演示');
      if (viewport.width===1380) {
        await guide.locator('.guide-menu').click();
        await guide.locator('.guide-index .guide-primary').click();
      }
    }
    await page.keyboard.press('Escape');
    await guide.waitFor({state:'hidden'});
    assert.equal(await page.locator('#userCharacterSearch').inputValue(),'真红');
    assert.equal(await page.evaluate(()=>userActiveRoute),'characters');
    assert.equal(requests.filter(url=>url==='/release/guide-complete').length,2);
    assert.equal(requests.filter(url=>/^\/(inventory|vision)\//.test(url) && url!=='/inventory/status').length,0);
    assert.deepEqual(errors,[]);
    console.log('Guide passed:', total,'steps,',routes.size,'routes, mandatory gate, resume, retry, replay and preserved state.');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}
run().catch(error => {console.error(error); process.exitCode=1;});
