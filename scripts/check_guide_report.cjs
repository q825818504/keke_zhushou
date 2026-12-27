const {chromium}=require('../desktop/node_modules/playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const local=pathToFileURL(path.join(root,'artifacts/user-guide/report.html')).href;

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const errors=[];
  try {
    const context=await browser.newContext({locale:'zh-CN',viewport:{width:1366,height:820}});
    context.setDefaultTimeout(12000);
    context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
    context.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
    const report=await context.newPage();
    await report.goto(local);
    const rows=report.locator('article:visible');
    assert.equal(await rows.count(),100);
    await report.screenshot({path:path.join(root,'artifacts/user-guide/report.png')});
    const links=await rows.evaluateAll(entries=>entries.map(row=>({
      title:row.querySelector('.answer b').textContent,url:row.querySelector('.view').href
    })));
    await report.locator('#chapter').selectOption({label:'背包管理'});
    assert.equal(await rows.count(),10);
    await report.locator('#q').fill('双暴');
    assert(await rows.count()>=1);
    await report.locator('#clear').click();
    await report.locator('#before').selectOption('no');
    assert.equal(await rows.count(),100-require('../artifacts/user-guide/control.json').summary.demonstrated);
    await report.locator('#clear').click();
    await rows.first().locator('summary').click();
    for(const width of [1366,960,768,400]) {
      await report.setViewportSize({width,height:800});
      assert.equal(await report.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'width '+width);
    }
    const popup=context.waitForEvent('page');
    await rows.first().locator('.view').click();
    const example=await popup;
    await example.locator('.guide-return').waitFor();
    assert.equal(await example.locator('.guide-copy h2').innerText(),links[0].title);
    await example.close();
    // Some different user questions have the same answer. Include every
    // remaining manual entry in the link check, even outside the question set.
    const manual=await context.newPage();
    await manual.goto(new URL('optimized/manual.html',local).href);
    const book=await manual.locator('article').evaluateAll(entries=>entries.map(row=>({
      title:row.querySelector('h4').textContent.replace(/^\d+\.\d+\s+/,''),url:row.querySelector('a').href
    })));
    assert.equal(book.length,102);
    for (const entry of book) {
      const tested=links.find(link=>link.url===entry.url);
      if(tested) assert.equal(entry.title,tested.title);
      else links.push(entry);
    }
    await manual.close();
    let verified=1,index=1;
    const worker=async()=>{
      const page=await context.newPage();
      while(index<links.length) {
        const link=links[index++];
        assert(link.url.startsWith(local.replace('report.html','optimized/preview.html#step-')));
        await page.goto('about:blank');
        await page.goto(link.url);
        await page.locator('.guide-return').waitFor();
        assert.equal(await page.locator('.guide-copy h2').innerText(),link.title);
        assert(await page.locator('.guide-example-error').isHidden());
        verified++;
      }
      await page.close();
    };
    await Promise.all([worker(),worker(),worker()]);
    assert.equal(verified,links.length);
    assert.deepEqual(errors,[]);
    console.log('Report: 4 widths, filters, 100/100 report links and all 102 manual destinations verified offline.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e); process.exitCode=1;});
