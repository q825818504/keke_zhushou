// Offline browser test. Only synthetic records and an in-page fixture may respond.
const assert=require("node:assert/strict");
const {chromium}=require("../desktop/node_modules/playwright");
const path=require("node:path");

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1200,height:880}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>route.abort());
    await page.setContent('<body class="desktop-mode user-mode"><main class="main-content"><section id="userInventoryManagementRoute"></section></main></body>');
    for(const file of ["styles.css","desktop/desktop.css"])await page.addStyleTag({path:path.resolve(__dirname,"..",file)});
    for(const file of ["view.js","inventory_management.js"])await page.addScriptTag({path:path.resolve(__dirname,"..",file)});
    await page.evaluate(()=>{
      const profiles=["A","B"].map(account=>({account,display_name:"模拟账号 "+account}));
      window.fixture={calls:[],phase:0,consent:true,version:1};
      window.fetch=async(url,options)=>{
        const {phase,consent,version}=fixture;
        const body=options.body && JSON.parse(options.body);
        if(body)fixture.calls.push([url,body]);
        if(url==="/inventory/status") {
          const running=phase===1||phase===2;
          if(running)fixture.phase++;
          return Response.json({config:{account:"A"},account_profiles:profiles,
            native_risk:{acknowledged:consent,enabled:consent},state_action_job:{running,message:"进度 "+phase,total:2,completed:phase-1}});
        }
        if(url.startsWith("/inventory/snapshot?")){
          const p=new URL(url,"http://fixture/").searchParams, a=p.get("account");
          const native=p.get("source")!=="ocr:dummy";
          const records=["tape","tape","drive"].map((category,i)=>({
            category,instance_id:"id"+i,name:a+"-"+version+"-"+i,rarity:"gold",
            is_equipped:false,is_locked:native?(a==="B"):null,is_discarded:native?false:null
          }));
          return Response.json({inventory:{equipment:{records,source:{adapter:native?"nte-native-v1":"fixture"}}},
            selected_source:native?"native":"ocr:dummy",sources:[{id:"native"},{id:"ocr:dummy"}]});
        }
        if(url.endsWith("/state-preview"))return Response.json({items:[{name:"模拟装备",category:"tape"}],total:1,target:true,token:"mock"});
        if(url.endsWith("/state-start")){fixture.phase=1;return Response.json({});}
        throw Error(url);
      };
      KekeInventoryManagement.render();
    });
    const card=page.locator("[data-bm-card=id0]");
    const action=key=>page.locator('[data-bm-action="'+key+'"]');
    const choose=async(sel,value,title)=>{
      await page.selectOption(sel,value);
      await page.waitForFunction(s=>document.querySelector(".bm-card-title b")?.textContent===s && !document.querySelector("#bmSource").disabled,title);
    };
    await card.focus();
    const empty=page.locator(".bm-empty");
    assert.equal(await empty.count(),0);
    await page.fill("#bmSearch","no match");
    assert.match(await empty.innerText(),/没有符合条件的条目/);
    assert.equal(await page.locator(".bm-item-grid").count(),0);
    await page.fill("#bmSearch","");
    assert.equal(await empty.count(),0);
    await card.focus();
    await page.keyboard.press("Space");
    assert.equal(await card.getAttribute("aria-pressed"),"true");
    await page.keyboard.press("Control+Enter");
    assert.equal(await card.getAttribute("aria-pressed"),"false");
    await card.click();
    await page.evaluate(()=>window.original=document.querySelector("[data-bm-card=id0]"));
    await action("lock").click();
    await page.locator(".bm-confirm-dialog [data-cancel]").click();
    await page.getByText("已取消，未修改游戏状态。").waitFor();
    assert.equal(await page.evaluate(()=>fixture.calls.length),1);
    await action("discard").click();
    await page.locator(".bm-confirm-dialog [data-confirm]").click();
    await action("cancel-state").waitFor();
    await page.waitForFunction(()=>document.querySelector(".bm-status-line").textContent==="进度 2");
    assert(await page.evaluate(()=>original===document.querySelector("[data-bm-card=id0]")),"poll replaced item");
    assert(await action("lock").isDisabled() && await action("discard").isDisabled());
    await page.waitForFunction(()=>!original.isConnected && document.querySelector(".bm-status-line").textContent.startsWith("进度 3"));
    assert.deepEqual(await page.evaluate(()=>fixture.calls.map(([u,b])=>[u.split("/").pop(),b.field||b.token,b.instance_ids])),[
      ["state-preview","locked",["id0"]],["state-preview","discarded",["id0"]],["state-start","mock",undefined]
    ]);
    assert.equal(await card.getAttribute("aria-pressed"),"false");
    await card.click();
    await choose("#bmAccount","B","B-1-0");
    assert.equal(await card.getAttribute("aria-pressed"),"false");
    await card.click();
    assert.equal(await action("lock").innerText(),"解锁");
    await choose("#bmSource","ocr:dummy","B-1-0");
    await card.click();
    assert(await action("lock").isDisabled());
    await page.evaluate(()=>{fixture.consent=false;fixture.version++;});
    await choose("#bmSource","native","B-2-0");
    await card.click();
    assert(await action("lock").isDisabled());
    assert.match(await action("lock").getAttribute("title"),/风险模式/);
    await page.locator("[data-bm-kind=drive]").click();
    assert.equal(await page.locator("[data-bm-card]").count(),1);
    await page.locator("[data-bm-kind=tape]").click();
    assert.equal(await page.locator("[data-bm-card]").count(),2);
    assert.equal(await card.getAttribute("aria-pressed"),"false");
    assert.deepEqual(errors,[]);
    console.log("Backpack: keyboard, confirmation, cancellation, progress, account/source isolation, category and permissions passed.");
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
