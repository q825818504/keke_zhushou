/* Run after prepare_public.py. Uses a temporary Windows profile and no live game. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {chromium} = require('../desktop/node_modules/playwright');
const root = path.resolve(__dirname, '..');
const captures = path.join(root, 'artifacts', 'role-build-ultra');
fs.mkdirSync(captures, {recursive:true});
const profile = fs.mkdtempSync(path.join(root, 'build', 'ultra-test-'));
const config = path.join(profile, 'inventory', 'Ultra', '123456789012.json');

(async () => {
  const server = spawn(path.join(root, '.venv-ocr/Scripts/python.exe'), ['scripts/ultra_browser_fixture.py'], {
    cwd:root, windowsHide:true, env:{...process.env, PYTHONUTF8:'1', LOCALAPPDATA:profile, KEKE_ULTRA_TEST_DIR:profile}
  });
  let browser, page;
  try {
    const port = await new Promise((resolve, reject) => {
      let output = '';
      server.stdout.on('data', chunk => {
        output += chunk;
        if (output.includes('\n')) resolve(JSON.parse(output.split('\n')[0]).port);
      });
      server.on('error', reject);
      server.stderr.on('data', chunk => process.stderr.write(chunk));
      server.on('exit', code => reject(Error('Ultra test server exited ' + code)));
    });
    browser = await chromium.launch({channel:'chrome', headless:true});
    page = await browser.newPage({viewport:{width:1380,height:900}});
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + port);
    await page.locator('#releaseNotesDialog button').click();
    const nav = page.locator('[data-user-route="role-build-ultra"]');
    const panel = page.locator('#userRoleBuildUltraRoute');
    const inPanel = selector => panel.locator(selector);
    const total = () => inPanel('.rb-score-total > b:not(.rb-grade)').innerText();
    const radio = (kind, name, value) => inPanel(`input[data-kind="${kind}"][data-affix="${name}"][value="${value}"]`);
    const set = (kind, name, value) => radio(kind, name, value).check();
    const active = () => inPanel('.rb-priority-scale input:checked:not([value="0"])').count();
    const tab = name => inPanel(`[data-role-build-tab="${name}"]`).click();
    const selectRole = id => inPanel(`[data-cassette-score-role="${id}"]`).click();
    const file = () => JSON.parse(fs.readFileSync(config, 'utf8'));
    const save = async () => {
      await inPanel('[data-save-priorities]').click();
      await inPanel('.rb-priority-status:not(.is-pending)').waitFor();
    };
    const screenshot = async name => {
      await page.evaluate(async () => {
        document.activeElement?.blur();
        document.querySelector('.main-content').scrollTo({top:0,behavior:'instant'});
        await Promise.all(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished.catch(()=>{})));
      });
      await page.screenshot({path:path.join(captures, name + '.png')});
    };
    const calculate = async () => {
      await inPanel('[data-build-calculate]').click();
      await inPanel('[data-build-save]:enabled').waitFor();
    };
    const guide = () => page.evaluate(() => JSON.stringify(Object.values(characterData).map(data=>data.knowledge?.recommended?.cassette)));
    const original = await guide();
    assert.equal(await nav.getAttribute('aria-label'), '角色配装 Ultra');
    assert.equal(await nav.locator('.role-build-ultra').innerText(), 'Ultra');
    assert.equal(await nav.evaluate(el=>el.previousElementSibling.dataset.userRoute), 'role-build-plus');
    assert.equal(await nav.locator('.role-build-ultra').evaluate(el=>getComputedStyle(el,'::before').animationName), 'ultra-twinkle');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await nav.locator('.role-build-ultra').evaluate(el=>getComputedStyle(el,'::before').animationName), 'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await nav.screenshot({path:path.join(captures,'badge.png')});
    await nav.click();
    await inPanel('.rb-priorities').waitFor();
    assert.equal(await inPanel('.rb-priority-row').count(), 26);
    assert.equal(await radio('sub','暴击率',0).evaluate(input=>input.nextElementSibling.textContent), '—');
    assert.match(await radio('sub','暴击率',0).getAttribute('aria-label'), /未启用.*只计基础分/);
    assert.match(await radio('sub','暴击率',4).getAttribute('aria-label'), /命中时优先级按 4 计算/);
    assert.equal(await active(), 0);
    const base = kind => inPanel(`[data-priority-base="${kind}"] b`).innerText();
    assert.equal(await base('main'), '按 P0（25%）计分');
    assert.equal(await base('sub'), '只计基础分');
    assert.equal(await total(), '—');
    assert.ok(!fs.existsSync(config));
    await screenshot('blank');
    await tab('calculate');
    assert.ok(await inPanel('[data-build-calculate]').isDisabled());
    assert.deepEqual(await inPanel('.rb-item-score strong').allInnerTexts(), ['—','—']);
    await inPanel('[data-edit-priorities]').click();
    await set('main','暴击率',5);
    await set('sub','生命值',5);
    assert.equal(await total(), '—', 'draft must not score');
    assert.ok(!fs.existsSync(config), 'editing alone never writes preferences');
    await selectRole(1052);
    assert.equal(await active(), 0, 'other roles start blank');
    await selectRole(1046);
    assert.equal(await active(), 2, 'draft survives role changes');
    await set('sub','暴击伤害',4);
    await set('sub','通用伤害增强',4);
    assert.equal(await base('sub'), '只计基础分');
    await set('sub','环合强度',3);
    assert.equal(await base('sub'), '只计基础分');
    assert.equal(await base('main'), '按 P0（25%）计分');
    await save();
    // The item matches P5/P4/P4, the strongest three enabled stats.
    assert.equal(await total(), '100.6');
    await screenshot('hit-priorities');
    await tab('calculate');
    assert.deepEqual(await inPanel('.rb-item-score strong').allInnerTexts(), ['92.5','81.3']);
    assert.match(await inPanel('.rb-sub-breakdown').last().innerText(), /命中 3\/4.*基础 25 \+ 奖励 56\.25/s);
    const gearShot = async name => {
      await page.evaluate(()=>document.activeElement?.blur());
      await inPanel('.rb-current-gear').scrollIntoViewIfNeeded();
      await inPanel('.rb-current-gear').screenshot({path:path.join(captures, name+'.png')});
    };
    await gearShot('three-hits');
    await tab('priorities');
    await set('sub','倾陷强度',1);
    assert.equal(await total(), '100.6');
    await save();
    assert.equal(await total(), '100.6','the additional P1 is not on either item');
    await tab('calculate');
    assert.deepEqual(await inPanel('.rb-item-score strong').allInnerTexts(), ['92.5','81.3']);
    await tab('priorities');
    await set('sub','倾陷强度',0);
    await set('sub','防御力',1);
    assert.equal(await total(), '100.6', 'pending P1 has no effect until explicitly saved');
    await save();
    assert.equal(await total(), '105.3');
    await tab('calculate');
    assert.deepEqual(await inPanel('.rb-item-score strong').allInnerTexts(), ['96.3','90.6']);
    assert.match(await inPanel('.rb-sub-breakdown').first().innerText(), /命中 4\/4.*基础 10 \+ 奖励 26\.25/s);
    await gearShot('four-hits');
    await tab('priorities');
    await inPanel('[data-clear-priorities]').click();
    await set('main','暴击率',5);
    await set('sub','生命值',5);
    await save();
    assert.deepEqual(file().roles, {'1046':{main:{暴击率:5},sub:{生命值:5}}});
    assert.equal(await total(), '81.9');
    await screenshot('saved');
    await inPanel('[data-priority-calculate]').click();
    assert.deepEqual(await inPanel('.rb-item-score strong').allInnerTexts(), ['77.5','43.8']);
    assert.match(await inPanel('.rb-item-breakdown').innerText(), /副属性 17\.5/);
    assert.match(await inPanel('.rb-scoring-help').textContent(), /基础分和命中奖励/);
    await calculate();
    assert.equal(await total(), '110.0', 'worker picks 12 cells at 43.75 and 5 cells at 25, plus the 77.5 tape');
    assert.match(await inPanel('.rb-current-gear').innerText(), /#1\b/);
    await inPanel('[data-build-save]').click();
    await inPanel('.rb-action-notice').filter({hasText:'方案已保存'}).waitFor();
    await screenshot('calculated');
    await tab('priorities');
    await inPanel('[data-clear-priorities]').click();
    assert.equal(await active(), 0);
    assert.equal(await total(), '81.9');
    await inPanel('[data-undo-priorities]').click();
    assert.equal(await active(), 2);
    await set('main','暴击率',1);
    await set('main','环合强度',5);
    await set('sub','生命值',1);
    await set('sub','攻击力',5);
    assert.equal(file().roles['1046'].main.暴击率, 5);
    await save();
    assert.equal(await total(), '38.4', 'P1 hit compared to the best available P5');
    await tab('calculate');
    assert.ok(await inPanel('[data-build-save]').isDisabled(), 'old result invalid after priority change');
    assert.deepEqual(await inPanel('.rb-item-score strong').allInnerTexts(), ['35.5','28.8']);
    assert.match(await inPanel('[data-cassette-score-role="1046"]').innerText(), /38\.4/);
    await tab('game');
    assert.equal(await inPanel('.rb-item-score strong').first().innerText(), '35.5', 'saved plan is rescored');
    assert.ok(await inPanel('[data-build-equip]').isEnabled());
    await tab('calculate');
    await calculate();
    assert.match(await inPanel('.rb-current-gear').innerText(), /#6\b/);
    assert.equal(await inPanel('.rb-item-score strong').first().innerText(), '77.5');
    assert.ok((await inPanel('.rb-current-gear').innerText()).includes('驱动块 B'));
    assert.equal(await guide(), original, 'catalog remains untouched');
    await page.locator('[data-user-route="role-build-plus"]').click();
    const plus = page.locator('#userRoleBuildPlusRoute');
    await plus.locator('.rb-current-gear').waitFor();
    assert.equal(await plus.locator('[data-role-build-tab="priorities"]').count(), 0);
    assert.match(await plus.locator('.rb-current-gear .rb-item-breakdown').innerText(), /主属性 15\.0/);
    await page.evaluate(()=>localStorage.clear());
    await page.reload();
    await nav.click();
    await inPanel('.rb-priorities').waitFor();
    assert.equal(await total(), '38.4', 'reload reads the file without WebView storage');
    assert.equal(await active(), 4);
    await set('sub','暴击率',4);
    await set('sub','暴击伤害',3);
    await set('main','攻击力百分比',3);
    await screenshot('editing');
    await save();
    await screenshot('priorities');
    for (const width of [1120,960,880,760,600,390]) {
      await page.setViewportSize({width,height:width===960?680:844});
      const overflow = await page.evaluate(() => ['.main-content','.desktop-sidebar','.rb-priorities','.rb-priority-groups']
        .filter(selector => { const el=document.querySelector(selector); return el.scrollWidth > el.clientWidth + 1; }));
      assert.deepEqual(overflow, [], 'horizontal overflow at width ' + width + ' ' + overflow);
      if ([960,390].includes(width)) await screenshot('width-' + width);
      if (width === 960) {
        await page.evaluate(()=>document.querySelector('.main-content').scrollTo({top:9999, behavior:'instant'}));
        const rect = await inPanel('[data-save-priorities]').boundingBox();
        assert.ok(rect.y >= 60 && rect.y < 640, 'save action remains visible at end of list');
        await page.screenshot({path:path.join(captures,'scrolled.png')});
      }
    }
    await page.setViewportSize({width:1380,height:900});
    // The fixture dispatches only to World. Executing an existing plan must keep
    // the new preferences, including after the fresh inventory snapshot arrives.
    const settingsBeforeEquip = file();
    await tab('game');
    const savedTotal = await total();
    await inPanel('[data-build-equip]').click();
    await inPanel('[data-build-execute]').click();
    await inPanel('.rb-operation-status').filter({hasText:'装配完成'}).waitFor({timeout:15000});
    await inPanel('[data-build-unequip]:enabled').waitFor();
    await tab('calculate');
    await inPanel('.rb-current-gear').filter({hasText:'当前驱动 6 块'}).waitFor();
    assert.equal(await total(), savedTotal, 'the equipped items and saved plan receive identical custom scores');
    assert.deepEqual(file(), settingsBeforeEquip);
    await tab('priorities');
    assert.equal(await active(), 7);
    await selectRole(1052);
    await set('sub','防御力',4);
    const previous = fs.readFileSync(config);
    fs.writeFileSync(config, 'invalid');
    await inPanel('[data-save-priorities]').click();
    await inPanel('.rb-priority-status').filter({hasText:'原文件已保留'}).waitFor();
    assert.equal(fs.readFileSync(config, 'utf8'), 'invalid');
    assert.ok(await radio('sub','防御力',4).isChecked(), 'failed save keeps draft for retry');
    fs.writeFileSync(config, previous);
    await save();
    assert.equal(await total(), '—', 'a partial priority list cannot inherit guide weights');
    assert.equal(file().roles['1052'].sub.防御力, 4);
    await selectRole(1046);
    await inPanel('[data-clear-priorities]').click();
    await save();
    assert.equal(await total(), '—');
    assert.deepEqual(file().roles, {'1052':{main:{},sub:{防御力:4}}});
    await page.reload();
    await nav.click();
    await inPanel('.rb-priorities').waitFor();
    assert.equal(await active(), 0);
    assert.deepEqual(errors, []);
    console.log('Ultra passed: blank defaults, explicit save, file persistence, role isolation, real optimizer, saved plan rescoring, simulated equip and refresh, PLUS isolation, reset and responsive layout.');
  } catch (error) {
    if (page) {
      console.error(await page.locator('#userRoleBuildUltraRoute').innerText({timeout:1000}).then(s=>s.slice(0,550)).catch(()=>''));
      await page.screenshot({path:path.join(captures,'failed.png')}).catch(()=>{});
    }
    throw error;
  } finally {
    if (browser) await browser.close();
    server.kill();
    if (server.exitCode === null && !server.signalCode) await new Promise(resolve=>server.once('exit',resolve));
    fs.rmSync(profile, {recursive:true,force:true,maxRetries:3});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
