// Check the exact file:// experience a reviewer gets after unpacking the ZIP.
const {chromium}=require('../desktop/node_modules/playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');

(async () => {
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const html=path.resolve(process.argv[2]||'artifacts/user-guide/optimized/preview.html');
    const local=pathToFileURL(html).href;
    const page=await browser.newPage({viewport:{width:1280,height:800},locale:'zh-CN'});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(['error','warning'].includes(e.type()))errors.push(e.text().slice(0,240));});
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
    await page.goto(local);
    const next=page.locator('.guide-card .guide-primary');
    await next.waitFor();
    const pages=await page.evaluate(()=>KekeGuideLessons.flatMap(c=>c.pages.map(p=>p.topics.map(t=>t.title))));
    assert.equal(await page.locator('.guide-card progress').evaluate(p=>p.max),pages.length);
    const step=page.locator('.guide-point');
    for (let i=0;i<pages.length;i++) {
      assert.equal(await step.count(),pages[i].length);
      if(i===0 || i===pages.length-1) {
        await step.first().click();
        const previous=page.locator('.guide-detail-nav').getByText('上一项');
        const following=page.locator('.guide-detail-nav').getByText('下一项');
        assert(await previous.isDisabled());
        for(let k=1;k<pages[i].length;k++) {
          await following.click();
          assert.equal(await page.locator('.guide-copy h2').innerText(),pages[i][k]);
        }
        assert(await following.isDisabled());
        await previous.click();
        await page.locator('.guide-return').click();
      }
      assert.equal(await page.locator('.guide-example-error:visible').count(),0);
      if (i+1<pages.length) await next.click();
    }
    assert.equal(await next.textContent(),'已阅读完毕');
    await next.click();
    await page.locator('#again').click();
    await page.locator('.guide-chapters button').filter({hasText:'角色配装 Ultra'}).click();
    await next.waitFor();
    assert.equal(await page.locator('iframe').evaluate(f=>f.contentDocument.querySelector('[aria-current="page"]').dataset.userRoute),'role-build-ultra');
    await page.keyboard.press('Escape');
    for (const [n,k] of [[1,1],[14,2],[26,1],[31,2],[pages.length,2]]) {
      await page.goto('about:blank');
      await page.goto(local+'#step-'+n+'-'+k);
      await page.locator('.guide-return').waitFor();
      assert.equal(await page.locator('.guide-copy h2').innerText(),pages[n-1][k-1]);
      assert.equal(await page.locator('.guide-example-error:visible').count(),0);
      assert.equal(await page.locator('.guide-menu:visible').count(),1);
      assert.equal(await page.locator('iframe').evaluate(f=>f.contentDocument.body.inert),true);
    }
    await page.goto(new URL('manual.html',local).href);
    assert.equal(await page.locator('article:visible').count(),pages.flat().length);
    assert.equal(await page.locator('nav a').count(),12);
    assert.equal(await page.locator('details').count(),12);
    const links=await page.locator('article a').evaluateAll(nodes=>nodes.map(node=>node.hash));
    assert.deepEqual(links,pages.flatMap((items,n)=>items.map((_,i)=>'#step-'+(n+1)+'-'+(i+1))));
    for(const width of [1380,960,768,390]) {
      await page.setViewportSize({width,height:850});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'manual width '+width);
    }
    await page.setViewportSize({width:1380,height:900});
    await page.screenshot({path:path.resolve('artifacts/user-guide/manual.png')});
    await page.locator('input').fill('双暴');
    assert(await page.locator('#s-26-1').isVisible());
    await page.locator('input').fill('没有这张卡片 xyz');
    assert(await page.locator('#none').isVisible());
    await page.locator('nav a[href="#role-build-ultra"]').click();
    assert(await page.locator('#role-build-ultra').isVisible());
    assert.equal(await page.locator('article:visible').count(),pages.flat().length);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('article:visible').count(),pages.flat().length);
    assert.deepEqual([...new Set(errors)],[]);
    console.log('Offline preview:',pages.length,'pages, confirmation, chapter replay, 5 jumps,',links.length,'manual links, search and print passed. No network requests.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
