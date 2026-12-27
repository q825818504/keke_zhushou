// Follow the instructions in the normal application after completing the gate.
// This test has a disposable profile and a synthetic four-item inventory.
// No game, live account, component or real attachment is involved.
const { chromium }=require('../desktop/node_modules/playwright');
const { spawn }=require('node:child_process');
const { once }=require('node:events');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const output=path.join(root,'build','guide-workflows.json');

(async()=>{
  const server=spawn(path.join(root,'.venv-ocr/Scripts/python.exe'),['-B','-u','scripts/guide_session_server.py','build/desktop/public'],
    {cwd:root,windowsHide:true,env:{...process.env,PYTHONUTF8:'1'}});
  server.stderr.pipe(process.stderr);
  const checks=[],errors=[];
  const pass=(label)=>{checks.push(label); console.log(label);};
  let browser;
  try {
    const port=await new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.once('exit',()=>reject(Error('Fixture stopped')));
      server.stdout.once('data',port=>resolve(Number(port)));
    });
    const host='http://127.0.0.1:'+port;
    browser=await chromium.launch({channel:'chrome',headless:true});
    const page=await browser.newPage({locale:'zh-CN',viewport:{width:1152,height:648}});
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>errors.push(e.message));
    const records=[['暴击率','暴击伤害'],['暴击率'],['暴击伤害'],['暴击伤害','暴击率','生命值']].map((stats,i)=>({
      category:'tape',name:'样例空幕'+i,instance_id:'example-'+i,level:10,rarity:'gold',
      sub_attributes:stats.map(name=>({name,value:0.05,is_percent:true}))
    }));
    await page.route('**/*',route=>{
      const req=route.request(), url=new URL(req.url());
      if (url.origin!==host || req.method()==='POST' && !['/release/guide-complete','/release/ready','/release/acknowledge'].includes(url.pathname)) {
        errors.push(url.pathname);return route.abort();
      }
      if(url.pathname==='/inventory/snapshot') return route.fulfill({json:{
        sources:[{id:'ocr:example',label:'OCR',count:records.length}],selected_source:'ocr:example',
        inventory:{equipment:{records,coverage:{collection_complete:false},source:{adapter:'ocr-scan-v1'}}}
      }});
      return route.continue();
    });
    const first=s=>page.locator(s).first();
    const click=async s=>first(s).click();
    const route=name=>click('[data-user-route="'+name+'"]');
    const material=()=>first('#userCultivationMaterialList').innerText();
    const guide=first('#userGuideDialog');
    const replay=async q=>{
      await click('#userGuideButton');
      await first('#guideSearch').fill(q);
      await page.keyboard.press('Enter');
      await first('.guide-return').waitFor();
      assert.equal(await first('.guide-example-error').isHidden(),true);
      await page.keyboard.press('Escape');
      await guide.waitFor({state:'hidden'});
    };
    await page.goto(host+'/index.html?desktop=user');
    await first('.guide-points').waitFor();
    await click('.guide-walk');
    await click('.guide-spot');
    await page.keyboard.press('Escape');
    assert.equal(await guide.locator('progress').evaluate(p=>p.value),1);
    await page.reload();
    await first('.guide-points').waitFor();
    assert.equal(await guide.locator('progress').evaluate(p=>p.value),1);
    await page.evaluate(()=>{
      const next=document.querySelector('.guide-card .guide-primary');
      const count=document.querySelector('.guide-card progress').max;
      for(let i=1;i<count;i++)next.click();
    });
    await click('.guide-walk');
    await page.keyboard.press('ArrowRight');
    await click('.guide-return');
    const finish=first('.guide-card .guide-primary');
    assert.equal(await finish.innerText(),'已阅读完毕');
    await finish.click();
    await click('#releaseNotesDialog button');
    await first('#releaseNotesDialog').waitFor({state:'hidden'});
    pass('首尾页中断演练，重开保留未完成状态，明确确认后进入助手');

    await click('[data-user-team-roster-action="all"]');
    await click('[data-user-team-count="2"]');
    await click('[data-user-team-generate]');
    const members=await page.locator('.user-team-grid .user-team-member-copy b').allTextContents();
    assert.equal(members.length,8);
    assert.equal(new Set(members).size,8);
    pass('生成两队，核对 8 名角色无重复');

    await route('characters');
    await first('#userCharacterSearch').fill('真红');
    await click('[data-user-tab="skills"]');
    await click('.user-skill-card:has([data-user-skill-level]) > summary');
    const skill=first('.user-skill-card[open] dl');
    const level1=await skill.innerText();
    await first('[data-user-skill-level]').selectOption('2');
    assert.notEqual(await skill.innerText(),level1);
    pass('从技能卡切到 Lv.2，核对参数发生变化');
    await click('[data-user-tab="cultivation"]');
    const before=await material();
    await first('#userTargetLevel').press('Home');
    const levelChanged=await material();
    assert.notEqual(levelChanged,before);
    await first('[data-user-skill-target]:not(:disabled)').selectOption({index:0});
    assert.notEqual(await material(),levelChanged);
    const skillChanged=await material();
    await replay('技能目标');
    assert.equal(await material(),skillChanged);
    assert.equal(await first('#userCharacterSearch').inputValue(),'真红');
    pass('分别调整等级和技能目标，回看后材料、角色搜索保持原值');

    await route('arc-drives');
    await first('[data-user-arc-level]').selectOption('40');
    await click('[data-user-arc-rank="2"]');
    assert.equal(await first('[data-user-arc-level]').inputValue(),'40');
    assert.equal(await first('[data-user-arc-rank="2"]').getAttribute('aria-pressed'),'true');
    pass('弧盘 Lv.40 下切到 R2，等级保持不变');
    await route('cassettes');
    await click('[data-user-sky-quality="purple"]');
    assert.equal(await first('[data-user-sky-quality="purple"]').getAttribute('aria-pressed'),'true');
    assert.equal(await first('.cassette-required-grid').isVisible(),true);
    pass('切换紫色空幕，查看套装形状');
    await route('drive-blocks');
    await click('[data-user-driver-model="Ⅱ型"]');
    await first('[data-user-driver-level]').press('Home');
    const atZero=await first('[data-user-driver-stat]').innerText();
    await first('[data-user-driver-level]').press('End');
    assert.notEqual(atZero,await first('[data-user-driver-stat]').innerText());
    pass('选择Ⅱ型驱动并对比最低与最高强化的主属性');

    await route('inventory-management');
    await first('[data-bm-card]').waitFor();
    assert.equal(await page.locator('[data-bm-card]').count(),4);
    await click('[data-bm-action=filters]');
    await first('[data-filter=subs][value="暴击率"]').check();
    await first('[data-filter=subs][value="暴击伤害"]').check();
    assert.match(await first('.bm-filter-result').innerText(),/符合 4 件/);
    await first('[data-filter=counts][value="2"]').check();
    assert.match(await first('.bm-filter-result').innerText(),/符合 2 件/);
    await click('.bm-filter-dialog [data-select]');
    assert.equal(await page.locator('.bm-item-card.is-selected').count(),2);
    await replay('双暴');
    assert.equal(await page.locator('.bm-item-card.is-selected').count(),2);
    await click('[data-bm-action=clear-selection]');
    assert.equal(await page.locator('.bm-item-card.is-selected').count(),0);
    await page.keyboard.press('Control+a');
    assert.equal(await page.locator('.bm-item-card.is-selected').count(),2);
    assert.equal(await first('[data-bm-action=lock]').isDisabled(),true);
    pass('4 件样例筛出 2 件双暴，回看、清空、Ctrl+A 全选均正确，OCR 不可锁定');
    assert.deepEqual(errors,[]);
    fs.writeFileSync(output,JSON.stringify({checks,errors},null,2));
  } finally {
    if(browser) await browser.close();
    if(server.exitCode===null){const stop=once(server,'exit');server.stdin.end('\n');await stop;}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
