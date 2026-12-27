// Against either a packaged public/ folder or the current build. No game, no
// genuine player profiles, and no model-generated "human satisfaction" scores.
const { chromium } = require('../desktop/node_modules/playwright');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const tasks = require('./guide_tasks.cjs');
const root = path.resolve(__dirname, '..');
const source = path.resolve(process.argv[2] || 'build/desktop/public');
const output = path.resolve(process.argv[3] || 'artifacts/user-guide/users.json');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const key = hash(require.resolve('./guide_tasks.cjs'));
const sessions = [
  ['按按钮', 1380, 900], ['点高亮框', 960, 680], ['用键盘', 1280, 720],
  ['反复回看', 1024, 645], ['退出续读', 1366, 768], ['按错快捷键', 944, 641],
  ['小窗口', 768, 544], ['中途缩放', 1536, 864], ['保存失败重试', 1152, 648],
  ['尝试跳过', 1920, 1080]
];
const optionalPosts = new Set(['/release/guide-complete','/release/acknowledge','/release/ready']);
const normalize = value => value.normalize('NFKC').replace(/\s/g, '');
const server = () => {
  const fixture = spawn(path.join(root,'.venv-ocr/Scripts/python.exe'),['-B','-u','scripts/guide_session_server.py', source],
    {cwd:root, windowsHide:true, env:{...process.env, PYTHONUTF8:'1'}});
  fixture.stderr.pipe(process.stderr);
  const ready = new Promise((resolve,reject)=>{
    fixture.once('error',reject);
    fixture.once('exit',code=>reject(Error('Server stopped: '+code)));
    fixture.stdout.once('data',port=>resolve('http://127.0.0.1:'+Number(port)));
  });
  return { ready, async stop() {
    if (fixture.exitCode!==null) return;
    const done = once(fixture,'exit');
    fixture.stdin.end('\n');
    await done;
  }};
};

// Only the displayed step and its immediate neighbour count. Do not count text
// in the background, hidden chapters, or a glossary elsewhere as an answer.
function assess(task, pages) {
  const same = pages.filter(p=>normalize(p.chapter)===normalize(task.chapter) ||
    (task.chapter==='自动配队' && p.chapter.includes('自动配队')));
  const matches = same.map((p,i)=>{
    const pair = [p,same[i+1]].filter(Boolean);
    const single = normalize(p.text);
    const text = normalize(pair.map(x=>x.text).join(' '));
    const missing = task.facts.filter(re=>!re.test(text)).map(re=>re.source);
    const short = task.facts.every(re=>re.test(single));
    const focused = pair.some(x=>x.focused);
    return {steps: (short && p.focused ? [p] : pair).map(x=>x.n), missing, focused, short};
  });
  matches.sort((a,b)=>a.missing.length-b.missing.length || b.focused-a.focused ||
    a.steps.length-b.steps.length || b.short-a.short);
  const best = matches[0];
  return {explained:best?.missing.length===0, demonstrated: !!best?.focused && !best.missing.length,
    single:same.some(p=>p.focused && task.facts.every(re=>re.test(normalize(p.text)))),
    shown:same.some(p=>p.focused), evidence:best?.steps || [], missing:best?.missing || ['未定位章节']};
}

async function inspect(page, task) {
  return page.evaluate(selector=>{
    const d=document.querySelector('#userGuideDialog[open]');
    const card=d.querySelector('.guide-card'), spot=d.querySelector('.guide-spot');
    const next=card.querySelector('.guide-primary'), copy=card.querySelector('.guide-copy');
    const doc=d.querySelector('iframe').contentDocument;
    const s=spot.getBoundingClientRect(), c=card.getBoundingClientRect();
    const inside=r=>r.width>0 && r.height>0 && r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1;
    const hit=[...doc.querySelectorAll(selector)].some(el=>{
      const r=el.getBoundingClientRect();
      // Require most of the smaller rectangle to intersect the actual highlight.
      const intersection=Math.max(0,Math.min(r.right,s.right)-Math.max(r.left,s.left))
        * Math.max(0,Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top));
      return intersection>0 && intersection>=0.6*Math.min(r.width*r.height,s.width*s.height);
    });
    const step=card.querySelector('progress');
    return {n:step.value,total:step.max,chapter:card.querySelector('.guide-label').textContent.trim(),
      text:copy.innerText,heading:copy.querySelector('h2')?.textContent,focused:hit,caption:next.innerText,
      clipped:!inside(c)||!inside(s)||!inside(next.getBoundingClientRect())||copy.scrollWidth>copy.clientWidth+1,
      overlap:s.bottom>c.top && s.top<c.bottom && s.right>c.left && s.left<c.right,
      skipped:!!d.querySelector('.guide-card .guide-close:not([hidden]),.guide-card .guide-menu:not([hidden])'),
      blocked:document.querySelectorAll('dialog[open]').length!==1 || !d.matches(':modal'),
      arrow:[s.x+s.width/2,s.y+s.height/2],button:[next.getBoundingClientRect().x+next.offsetWidth/2,next.getBoundingClientRect().y+next.offsetHeight/2]};
  },task.target);
}

async function session(browser, task) {
  const profile=(task.id-1)%sessions.length;
  const [behaviour,width,height]=sessions[profile];
  const result={id:task.id,question:task.question,query:task.query,chapter:task.chapter,behaviour,viewport:width+'×'+height,
    completed:false,reopened:false,replay:false,walks:0,quiz:0,interruptions:[],clipped:[],overlap:[],errors:[],unexpectedRequests:[]};
  const local=server();
  const context=await browser.newContext({viewport:{width,height},locale:'zh-CN',reducedMotion:profile===2?'reduce':'no-preference'});
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  const next=page.locator('#userGuideDialog[open] .guide-card .guide-primary');
  const steps=[], examples=[];
  let confirmations=0;
  try {
    const host=await local.ready;
    page.on('pageerror',e=>result.errors.push(e.message));
    page.on('request',r=>{
      const url=new URL(r.url());
      if (url.pathname==='/release/guide-complete') confirmations++;
      if ((/^https?:/.test(url.protocol) && url.origin!==host) ||
          (r.method()==='POST' && !optionalPosts.has(url.pathname)) ||
          (/^\/(inventory|vision)\//.test(url.pathname) && url.pathname!=='/inventory/status')) result.unexpectedRequests.push(url.pathname);
    });
    await page.goto(host+'/index.html?desktop=user');
    await next.waitFor();
    const total=await page.locator('.guide-card progress').evaluate(p=>p.max);
    result.total=total;
    const midway=2+Math.floor((task.id*17)%(total-3));
    for(let n=1;n<=total;n++) {
      if(profile===3 && [midway,total-1].includes(n)){
        await page.locator('.guide-back').click();
        assert.equal((await inspect(page,task)).n,n-1);
        await next.click();
      }
      if(profile===4 && n===midway) { await page.reload(); await next.waitFor(); }
      if(profile===5 && n===midway) {
        await page.keyboard.press('Control+9');
        await page.keyboard.press('Control+a');
        assert.equal(await page.evaluate(()=>userActiveRoute),'team');
      }
      if(profile===7 && n===midway) {
        await page.setViewportSize({width:960,height:680});
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      }
      if(profile===9 && [1,midway,total].includes(n)){
        await page.keyboard.press('Escape');
        await page.mouse.click(2,2);
        if(!await next.isVisible()){
          result.interruptions.push(n);
          // A repeated Esc could close the modal without confirming it in 1.18.
          // Recover so the knowledge questions can still be evaluated on all pages.
          await page.reload();
          await next.waitFor();
        }
      }
      const screen=await inspect(page,task);
      assert.equal(screen.n,n,'lost step');
      assert(!screen.skipped && !screen.blocked,'mandatory route escaped');
      steps.push(screen);
      if (screen.overlap) result.overlap.push(n);
      if (screen.clipped) result.clipped.push(n);
      if(n===total) break;
      assert.notEqual(screen.caption,'已阅读完毕');
      if (profile===2) await page.keyboard.press('Enter');
      else if (profile===1 || (profile===6 && n%2)) await page.mouse.click(...screen.arrow);
      else await page.mouse.click(...screen.button);
    }
    assert.equal(steps.at(-1).caption,'已阅读完毕');
    assert.equal(confirmations,0);
    if (profile===8) {
      await page.route('**/release/guide-complete',route=>route.fulfill({status:500,json:{error:'保存失败，请重试'}}),{times:1});
      await next.click();
      await page.locator('.guide-error').waitFor();
      assert.equal((await inspect(page,task)).n,total);
    }
    await next.click();
    await page.locator('#userGuideDialog[open]').waitFor({state:'hidden'});
    assert.equal(confirmations,profile===8?2:1);
    result.completed=true;
    const notes=page.locator('#releaseNotesDialog[open]');
    await notes.locator('button').click();
    await notes.waitFor({state:'hidden'});
    await page.reload();
    await page.locator('#userGuideButton').waitFor();
    result.reopened=await page.locator('#userGuideDialog[open]').count()===0;
    await page.locator('#userGuideButton').click();
    const menu=page.locator('.guide-index');
    await menu.waitFor();
    // Use the same chapter labels in the baseline and in the revised manual.
    const chapter=menu.locator('.guide-chapters button').filter({has:page.locator('b').filter({hasText:
      new RegExp('^'+task.chapter.replace(/ /g,'\\s*')+(task.chapter==='自动配队'?'( 2.0)?':'')+'$')})}).first();
    await chapter.click();
    await next.waitFor();
    result.replay=normalize((await inspect(page,task)).chapter).startsWith(normalize(task.chapter));
    // Open every illustrated point of the assigned chapter in order. The
    // summary-only measurement stays separate even when details are available.
    const points=page.locator('.guide-points .guide-point');
    if (await points.count()) {
      const label=(await inspect(page,task)).chapter;
      const names=steps.filter(s=>s.chapter===label);
      for (const main of names) {
        // Also try an entire guided drill or quiz before reading its examples.
        // Touch the highlighted area, not any underlying application control.
        const walk=page.locator('.guide-walk:visible');
        if(await walk.count()) {
          const before=await inspect(page,task);
          await walk.click();
          for(let turn=0;turn<10;turn++) {
            const state=await inspect(page,task);
            assert.equal(state.n,before.n);
            assert(!state.clipped && !state.overlap,'drill clipped or covered');
            if(state.caption==='返回本页') {
              await next.click();
              result.walks++;
              break;
            }
            assert.equal(state.caption,'模拟点击');
            await page.mouse.click(...state.arrow);
          }
          assert.equal((await inspect(page,task)).heading,before.heading);
        }
        if(await page.locator('.guide-practice:visible').count()) {
          await page.locator('.guide-practice').click();
          const answers=page.locator('.guide-options button');
          await answers.nth(task.id%2).click();
          const feedback=page.locator('.guide-response');
          if(await feedback.getAttribute('data-correct')==='false') await answers.nth(1-task.id%2).click();
          assert.equal(await feedback.getAttribute('data-correct'),'true');
          await page.locator('.guide-return').click();
          result.quiz++;
        }
        const count=await points.count();
        for(let i=0;i<count;i++) {
          await points.nth(i).click();
          const item=await inspect(page,task);
          assert.equal(item.n,main.n-names[0].n+1);
          examples.push({...item,n:main.n+'.'+(i+1)});
          if (item.overlap) result.overlap.push(main.n+'.'+(i+1));
          if (item.clipped) result.clipped.push(main.n+'.'+(i+1));
          await page.locator('.guide-return').click();
        }
        if (main!==names.at(-1)) await next.click();
      }
      await page.locator('.guide-menu').click();
      for(const [term,field] of [[task.query,'searchRank'],[task.question,'questionRank']]) {
        await page.locator('#guideSearch').fill(term);
        const hits=page.locator('.guide-results button:has(b)');
        result[field]=null;
        const n=Math.min(await hits.count(),3);
        for(let k=0;k<n;k++) {
          await hits.nth(k).click();
          const text=await inspect(page,task);
          const answer=assess(task,[text]);
          await page.locator('.guide-menu').click();
          if(answer.demonstrated){
            result[field]=k+1;
            result[field+'Step']=examples.find(example=>example.heading===text.heading)?.n;
            break;
          }
        }
      }
    }
    await page.keyboard.press('Escape');
    await menu.waitFor({state:'hidden'});
    assert.equal(await page.locator('#userGuideDialog[open]').count(),0);
  } catch(err) {
    result.errors.push(String(err.message).split('\n')[0].slice(0,200)+' @ '+steps.length);
    await page.screenshot({path:output+'.'+task.id+'.png'}).catch(()=>{});
  } finally {
    await context.close();
    await local.stop();
  }
  const overview=assess(task,steps);
  const expanded=assess(task,examples);
  result.overview=overview.explained;
  return Object.assign(result,expanded.demonstrated || (!overview.explained && expanded.explained)?expanded:overview,
    {shown:expanded.shown || overview.shown, single:expanded.single || overview.single});
}

async function main() {
  fs.mkdirSync(path.dirname(output),{recursive:true});
  const total=Math.min(Number(process.argv[4])||100,100);
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const rows=[];
  let assigned=0;
  const save=()=>{
    rows.sort((a,b)=>a.id-b.id);
    const count=f=>rows.filter(f).length;
    const summary={attempts:rows.length,uninterrupted:count(r=>r.completed&&!r.interruptions.length),completed:count(r=>r.completed),reopened:count(r=>r.reopened),replay:count(r=>r.replay),
      overview:count(r=>r.overview),explained:count(r=>r.explained),shown:count(r=>r.shown),demonstrated:count(r=>r.demonstrated),
      single:count(r=>r.single),topThree:count(r=>r.searchRank),first:count(r=>r.searchRank===1),
      questionTopThree:count(r=>r.questionRank),questionFirst:count(r=>r.questionRank===1),
      walked:count(r=>r.walks>0),quiz:count(r=>r.quiz>0),
      blocked:count(r=>r.errors.length),layoutProblems:count(r=>r.overlap.length||r.clipped.length),
      unsafe:count(r=>r.unexpectedRequests.length)};
    const files=['user_guide.js','user_guide.css','guide_preview.js','guide_lessons.js','desktop.css','guide-preview.html'];
    const assets=Object.fromEntries(files.filter(f=>fs.existsSync(path.join(source,f))).map(f=>[f,hash(path.join(source,f))]));
    fs.writeFileSync(output,JSON.stringify({taskHash:key,testHash:hash(__filename),guideHash:assets['user_guide.js'],assets,summary,rows},null,2));
    console.log(JSON.stringify(summary));
    return summary;
  };
  const worker=async()=>{
    while(assigned<total) {
      const task=tasks[assigned++];
      const row=await session(browser,task);
      if(row.errors.length)console.error(row.id,row.errors.join(', '));
      rows.push(row);
      if(rows.length%10===0) save();
    }
  };
  try {
    await Promise.all(Array.from({length:3},worker));
    const summary=save();
    assert.equal(rows.length,total);
    if(summary.blocked || summary.unsafe || summary.uninterrupted!==total || summary.reopened!==total || summary.replay!==total || summary.layoutProblems) process.exitCode=1;
  } finally {await browser.close();}
}
main().catch(e=>{ console.error(e); process.exitCode=1; });
