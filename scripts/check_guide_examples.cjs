// Exercise all summary cards, expanded examples, and practice choices.
// Reads the actual preview elements. Checks for clipping inside nested scrollers
// as well as the position of the visible highlight, including after a resize.
const {chromium} = require('../desktop/node_modules/playwright');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const root=path.resolve(__dirname,'..');
const output=path.join(root,'build','guide-audit');
fs.mkdirSync(output,{recursive:true});

(async()=>{
  const server=spawn(path.join(root,'.venv-ocr/Scripts/python.exe'),['-B','-u','scripts/guide_session_server.py','build/desktop/public'],
    {cwd:root,windowsHide:true,env:{...process.env,PYTHONUTF8:'1'}});
  server.stderr.pipe(process.stderr);
  let browser;
  try {
    const port=await new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.once('exit',()=>reject(new Error('Fixture exited')));
      server.stdout.once('data',data=>resolve(Number(data)));
    });
    browser=await chromium.launch({channel:'chrome',headless:true});
    const page=await browser.newPage({locale:'zh-CN',viewport:{width:1280,height:720}});
    const errors=[];
    page.on('console',message=>{if (message.type()==='warning') errors.push(message.text());});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',request=>{
      const url=new URL(request.url());
      if (/^https?:/.test(url.protocol) && url.origin!=='http://127.0.0.1:'+port ||
        request.method()==='POST' && !['/release/ready','/release/guide-complete','/release/acknowledge'].includes(url.pathname) ||
        /^\/(inventory|vision)\//.test(url.pathname) && url.pathname!=='/inventory/status') errors.push(url.pathname);
    });
    await page.goto('http://127.0.0.1:'+port+'/index.html?desktop=user');
    const guide=page.locator('#userGuideDialog');
    await guide.locator('.guide-points').waitFor();
    const count=await page.evaluate(()=>KekeGuideLessons.flatMap(c=>c.pages).length);
    const picks = new Set(['1','1.3','1w1','1w3','3.3','5.1','5w4','6.2','9.2','12','14','14.2','15.1','16','16.3','18.1','19','22','22.1','22w4','23.2','25.2','25w3','25w5','26','26.2','26.3','27','30','30.2','31','32.2','36.2','37.2','37w2','38','40']);
    let captured=0;
    await page.exposeFunction('captureGuide',async (id,trouble)=>{
      if (trouble && ++captured>20) return;
      const {width}=page.viewportSize();
      await page.screenshot({path:path.join(output,width+'-'+id+'.png')});
    });
    const totals=[];
    const formats=process.argv.slice(2);
    if(!formats.length)formats.push('1380x900','1280x720','960x680','944x641','800x600','768x544');
    for (const format of formats) {
      const [width,height]=format.split('x').map(Number);
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const result=await page.evaluate(async ({count,stepShots})=>{
        const pages=KekeGuideLessons.flatMap(c=>c.pages);
        const dialog=document.querySelector('#userGuideDialog');
        const $=selector=>dialog.querySelector(selector);
        const doc=$('iframe').contentDocument;
        const card=$('.guide-card'),next=$('.guide-card .guide-primary'),back=$('.guide-back'),spot=$('.guide-spot');
        while(!back.disabled)back.click();
        const problems=[], checks=[], drills=[];
        function check(id,detail) {
          const box=spot.getBoundingClientRect(), c=card.getBoundingClientRect(),copy=$('.guide-copy');
          const issue=[];
          const inBounds=r=>r.width>0 && r.height>0 && r.top>=-1 && r.left>=-1 && r.bottom<=innerHeight+1 && r.right<=innerWidth+1;
          if(!inBounds(box)||!inBounds(c)||!inBounds(next.getBoundingClientRect()))issue.push('bounds');
          // The pointer is deliberately drawn outside the card. Check the actual
          // buttons and copy instead of counting that decoration as overflow.
          for (const el of card.querySelectorAll('header, footer, footer button, .guide-copy')) {
            if(!el.getClientRects().length) continue;
            const r=el.getBoundingClientRect();
            if(r.left<c.left-1 || r.right>c.right+1 || r.top<c.top-1 || r.bottom>c.bottom+1) issue.push('card overflow');
          }
          if(box.bottom>c.top&&box.top<c.bottom&&box.left<c.right&&box.right>c.left)issue.push('overlap');
          if(copy.scrollWidth>copy.clientWidth+2)issue.push('text clipped');
          if(copy.scrollHeight>copy.clientHeight+2)issue.push('scroll '+(copy.scrollHeight-copy.clientHeight));
          if(!$('.guide-example-error').hidden)issue.push('fallback');
          if(detail) {
            const panel=doc.querySelector('[data-user-route-panel]:not([hidden])');
            const node=panel.querySelector(detail.target)||doc.querySelector(detail.target);
            if (!node) issue.push('missing');
            else {
              const r=node.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
              if(x<box.left||x>box.right||y<box.top||y>box.bottom)issue.push('focus drift');
              for(let parent=node.parentElement;parent;parent=parent.parentElement) {
                const css=doc.defaultView.getComputedStyle(parent);
                const p=parent.getBoundingClientRect();
                if ((/hidden|auto|scroll/.test(css.overflowY)&&(p.top>y||p.bottom<y))||
                    (/hidden|auto|scroll/.test(css.overflowX)&&(p.left>x||p.right<x))) {
                  issue.push('hidden by '+parent.className);break;
                }
              }
            }
          }
          if(document.querySelectorAll('dialog[open]').length!==1 || doc.querySelector('#nativeRiskDialog'))issue.push('extra dialog');
          if(issue.length)problems.push({id,issue,target:detail?.target,box:[box.x,box.y,box.width,box.height].map(Math.round),card:[c.x,c.y,c.width,c.height].map(Math.round)});
          checks.push(id);
          return issue.length>0;
        }
        async function verify(id,example) {
          const trouble=check(id,example);
          if(trouble || stepShots.includes(id)) await window.captureGuide(id,trouble);
        }
        for(let i=1;i<=count;i++){
          const p=pages[i-1];
          const demo=p.topics[i===count?p.topics.length-1:0];
          await verify(String(i),demo);
          for(let j=0;j<p.topics.length;j++){
            dialog.querySelectorAll('.guide-point')[j].click();
            const detail=p.topics[j];
            if($('.guide-copy h2').textContent!==detail.title) throw Error('Wrong topic');
            await verify(i+'.'+(j+1),detail);
            $('.guide-return').click();
          }
          if (p.drill) {
            if ($('.guide-walk').hidden) throw Error('No exercise at '+i);
            const bookmark=localStorage.getItem('keke-guide-progress');
            $('.guide-walk').click();
            if(!back.disabled) throw Error('Drill starts with a back button');
            for(let j=0;j<p.drill.steps.length;j++) {
              const step=p.drill.steps[j], id=i+'w'+(j+1);
              if($('.guide-copy h2').textContent!==step.title || $('progress').value!==i) throw Error('Wrong drill '+id);
              await verify(id,step);
              const panel=doc.querySelector('[data-user-route-panel]:not([hidden])');
              const control=panel.querySelector(step.target)||doc.querySelector(step.target);
              const test=(ok,reason)=>{if(!ok)problems.push({id,issue:[reason]});};
              const inPanel=selector=>panel.querySelector(selector);
              if(step.scene==='selected') test(inPanel('[data-user-team-count="1"][aria-pressed="true"]')&&
                  panel.querySelectorAll('[data-user-team-roster][aria-pressed="true"]').length>=4,'roster');
              if(step.scene==='single') test(panel.querySelectorAll('.user-team-grid .user-team-member-copy b').length===4,'four roles');
              if(step.scene==='skills-2') test(inPanel('[data-user-skill-level]').value==='2' && inPanel('.user-skill-card[open] dd')?.textContent,'skill level');
              if(step.scene==='purple') test(inPanel('[data-user-sky-quality="purple"][aria-pressed="true"]'),'quality');
              if(step.scene==='rank') test(inPanel('[data-user-arc-rank="2"][aria-pressed="true"]'),'rank');
              if(step.scene==='zero') test(control?.value==='0','base level');
              if(step.target==='[data-user-driver-stat]') test(inPanel('[data-user-driver-level]').value==='10','level');
              if(step.scene==='files') test(inPanel('#readFileCount').textContent.includes('2 张'),'screenshot count');
              if(step.scene==='edited') test(JSON.parse(inPanel('[data-inventory-editor]').value).level===18,'edit');
              if(step.scene==='corrected') test(control?.innerText.includes('Lv.18'),'corrected record');
              if(step.scene==='pick-count') test(doc.querySelectorAll('[data-filter=subs]:checked').length===2 && !doc.querySelector('[data-filter=counts]:checked'),'two affixes');
              if(step.scene==='double') test(doc.querySelector('[data-filter=counts]:checked')?.value==='2','filter count');
              if(step.scene==='matched') test(panel.querySelectorAll('.bm-item-card.is-selected').length===3 && control?.textContent.includes('3 件已选'),'selection');
              if(step.target==='[data-role-lock]') test(control?.getAttribute('aria-pressed')===String(step.scene==='locked'),'lock');
              if(step.target==='[data-build-save]' || step.target==='[data-priority-calculate]') test(control && !control.disabled,'button disabled');
              if(step.scene==='both') test(inPanel('[data-kind=main][value="5"]:checked') && inPanel('[data-kind=sub][value="5"]:checked'),'priorities');
              drills.push({id,scene:step.scene,label:step.title,shown:control?.innerText?.slice(0,65),value:control?.value});
              if(j===1) {
                back.click();
                if($('.guide-copy h2').textContent!==p.drill.steps[0].title) throw Error('Drill back '+id);
                next.click();
              }
              if(j+1===p.drill.steps.length) {
                if(!spot.disabled || next.innerText!=='返回本页')throw Error('Drill skipped page '+id);
                next.click();
              } else (j%2===0?spot:next).click();
            }
            if($('.guide-copy h2').textContent!==p.heading || $('progress').value!==i ||
               localStorage.getItem('keke-guide-progress')!==bookmark) throw Error('Drill changed main progress at '+i);
          }
          if(!$('.guide-practice').hidden) {
            $('.guide-practice').click();
            const answer=p.topics.find(x=>x.practice).practice.answer;
            for(const choice of [1-answer,answer]) {
              dialog.querySelectorAll('.guide-options button')[choice].click();
              if($('.guide-response').dataset.correct!==String(answer===choice))throw Error('Wrong practice feedback');
              await verify(i+'q'+choice);
            }
            $('.guide-return').click();
          }
          if(i<count)next.click();
        }
        return {problems,checked:checks.length,drills};
      },{count,stepShots:width===1380 || width===768?[...picks]:[]});
      totals.push({format,...result});
      console.log(format,result.checked,'views,',result.problems.length,'layout issues:',result.problems.map(p=>p.id+':'+p.issue).join(' '));
      fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify(totals,null,2));
    }
    assert.deepEqual(errors,[]);
    assert(totals.every(r=>r.problems.length===0));
  }finally{
    if(browser)await browser.close();
    if(server.exitCode===null){const end=once(server,'exit');server.stdin.end('\n');await end;}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
