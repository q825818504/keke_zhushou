// Offline DOM benchmark. All rows and responses are artificial. No game I/O.
const { chromium } = require("../desktop/node_modules/playwright");
const path = require("node:path");
const assert = require("node:assert/strict");
const cwd = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const count = Number(process.argv[3] || 1200);

(async () => {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1380,height:900}, locale:"zh-CN"});
    const errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    await page.setContent('<body class="desktop-mode user-mode"><main class="main-content"><section id="userInventoryManagementRoute"></section></main></body>');
    for (const file of ["styles.css", "desktop/desktop.css"]) await page.addStyleTag({path:path.join(cwd,file)});
    await page.evaluate(n=>{
      const records = Array.from({length:n},(_,i)=>({
        category:"tape",instance_id:"t-"+i,name:"测试空幕 "+i,set_id:"Suit"+(i%12+1),
        is_equipped:!!(i%4), is_locked:false, is_discarded:false,
        rarity:i%2?"blue":"gold", main_attributes:[{name:"攻击力",value:i}],
        sub_attributes:[{name:i%3?"暴击率":"生命值",value:.024},{name:"暴击伤害",value:.067},{name:"环合强度",value:32}]
      }));
      window.fetch = async (url,options) => {
        if (options?.method==="POST") throw Error("Unexpected mutation");
        if (url==="/inventory/status") return Response.json({config:{account:"fixture"},job:{},account_profiles:[{account:"fixture",display_name:"fixture"}]});
        if (url.startsWith("/inventory/snapshot?")) return Response.json({
          inventory:{equipment:{records,source:{adapter:"ocr-scan-v1"}}},selected_source:"ocr:fixture",sources:[]
        });
        throw Error(url);
      };
    },count);
    const view = path.join(cwd,"view.js");
    if (require("node:fs").existsSync(view)) await page.addScriptTag({path:view});
    await page.addScriptTag({path:path.join(cwd,"inventory_management.js")});
    await page.evaluate(()=>KekeInventoryManagement.render());
    await page.locator("[data-bm-card]").first().waitFor();
    const data=await page.evaluate(async n=>{
      const $=s=>document.querySelector(s);
      const click=action=>$('[data-bm-action="'+action+'"]').click();
      const size=()=>document.querySelectorAll("[data-bm-card]").length;
      const selected=()=>document.querySelectorAll("[data-bm-card].is-selected").length;
      const check=(ok,msg)=>{if(!ok)throw Error(msg);};
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      const measure=async fn=>{
        await frame();
        const start=performance.now();
        fn();
        const js=performance.now()-start;
        void document.body.offsetHeight;
        return {handler:js,withLayout:performance.now()-start};
      };
      const pick=[], apply=[];
      check(size()===n,"initial count");
      for(let i=0;i<9;i++){
        pick.push(await measure(()=>document.querySelector('[data-bm-card="t-'+i+'"]').click()));
        check(selected()===1 && $('[data-bm-card="t-'+i+'"]').classList.contains("is-selected"),"wrong single selection");
      }
      click("select-visible");
      check(selected()===n,"select all");
      for(let i=0;i<5;i++) {
        click("filters");
        $('.bm-filter-dialog[open] [data-filter="subs"][value="暴击率"]').click();
        apply.push(await measure(()=>$(".bm-filter-dialog[open] [data-apply]").click()));
        check(size()===(i%2?n:Math.floor(2*n/3)) && selected()===Math.floor(2*n/3),"filter intersection "+[i,size(),selected()]);
        check($('[data-bm-action=lock]').disabled && $('[data-bm-action=discard]').disabled,"OCR state controls");
      }
      const input=$("#bmSearch");
      input.focus();
      input.value="t-11";
      const search=await measure(()=>input.dispatchEvent(new Event("input",{bubbles:true})));
      check([...document.querySelectorAll("[data-bm-card]")].every(e=>e.dataset.bmCard.startsWith("t-11")) && size()>0,"search");
      const median=xs=>Object.fromEntries(["handler","withLayout"].map(key=>[key,xs.map(x=>x[key]).sort((a,b)=>a-b)[Math.floor(xs.length/2)]]));
      return {n,pick:median(pick),apply:median(apply),search,keptInput:document.activeElement===input};
    },count);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(data,null,2));
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
