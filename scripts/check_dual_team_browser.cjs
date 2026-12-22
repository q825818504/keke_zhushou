const { chromium } = require("../desktop/node_modules/playwright");
const { spawn } = require("node:child_process");
const path = require("node:path");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const root = path.resolve(__dirname, "..");

async function checkPublic(page, url) {
  await page.goto(url);
  await page.getByRole("button", { name:"开始使用", exact:true }).click();
  const route = page.locator("#userTeamRoute");
  const click = key => page.locator("[" + key + "]").click();
  const pin = name => click('data-user-team-pin="'+name+'"');
  const generate = () => click("data-user-team-generate");
  const names = () => page.locator(".user-team-grid .user-team-member-copy b").allTextContents();
  assert.equal(await page.locator('[data-user-team-roster="塔吉多"]').count(), 0);
  assert.equal(await page.evaluate(() => !!window.teamGuideStore),false,"no editor in public build");
  await click("data-user-team-roster-action=all");
  await pin("残虹"); await pin("安魂曲");
  // A controlled pair of valid maintained teams is guaranteed to conflict. A particular
  // character is not a universal requirement as the production roster expands.
  await page.evaluate(() => {
    const top = id => teamTemplateKnowledge.teams.find(t=>t.source_core_character_id===id && t.source_order===1);
    window.teamGuideStore = { all:()=>[top("canhong"),top("anhunqu")] };
  });
  await generate();
  assert.match(await route.innerText(),/所有双队组合都存在角色冲突/);
  assert.equal((await names()).length,0);
  assert.equal(await page.locator("[data-user-team-pair]").count(),0);
  await page.evaluate(() => { delete window.teamGuideStore; });
  await generate();
  assert.equal(await page.locator("[data-user-team-pair]").count(),3);
  assert.equal(await page.locator("[data-user-team-candidate]").count(),0);
  const validate = async () => {
    const ids=await names();
    assert.equal(ids.length,8);
    assert.equal(new Set(ids).size,8);
    assert.deepEqual(await page.locator(".user-team-result .user-team-grid .is-core b").allTextContents(),["残虹","安魂曲"]);
    return ids;
  };
  const original=await validate();
  const next=page.locator('[data-user-team-pair="1"]');
  await next.click();
  const switched=await validate();
  assert.notDeepEqual(switched,original);
  assert.equal(await next.getAttribute("aria-pressed"),"true");
  assert(await next.evaluate(el=>el===document.activeElement));
  await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
  await validate();
  for (const width of [1366,900]) {
    await page.setViewportSize({width,height:950});
    await page.locator(".user-team-result").first().scrollIntoViewIfNeeded();
    const overflow=await page.evaluate(()=>[...document.querySelectorAll(".main-content,.user-team-result,.user-team-grid,.user-team-reason-grid")]
      .filter(n=>n.scrollWidth > n.clientWidth + 2).map(n=>n.className));
    assert.deepEqual(overflow,[],width+"px layout");
  }
  await click('data-user-team-count="1"'); await generate();
  assert.equal((await names()).length,4);
  assert.equal(await page.locator("[data-user-team-pair]").count(),0);
  assert(await page.locator("[data-user-team-candidate]").count()>0);
  await click('data-user-team-count="2"'); await pin("残虹"); await pin("安魂曲"); await generate();
  assert.equal(new Set(await names()).size,8);
  await page.evaluate(()=>{window.teamGuideStore={all:()=>[]};renderUserTeamRoute();});
  assert.match(await route.innerText(),/没有第一队候选/);
  assert.equal((await names()).length,0);
  await page.evaluate(()=>{
    const core=characterData["残虹"].id;
    window.teamGuideStore={all:()=>teamTemplateKnowledge.teams.filter(t=>t.source_core_character_id===core)};
    userTeamPinnedCoreNames=["残虹","安魂曲"];renderUserTeamRoute();
  });
  assert.match(await route.innerText(),/没有第二队候选/);
  assert.equal((await names()).length,0);
  await page.evaluate(()=>{window.teamGuideStore={all:()=>[]};userTeamPinnedCoreNames=["阿德勒","安魂曲"];renderUserTeamRoute();});
  assert.match(await page.locator(".user-team-pin-slots").innerText(),/阿德勒/);
  assert.equal(await page.locator('[data-user-team-pin="阿德勒"]').getAttribute("aria-pressed"),"true");
  assert.match(await route.innerText(),/没有第一队候选/);
  await click('data-user-team-count="1"'); await generate();
  assert.match(await page.locator(".user-team-pin-slots").innerText(),/阿德勒/);
  assert.equal((await names()).length,0,"never replace a stale pinned core");
  await page.evaluate(()=>{delete window.teamGuideStore;});
  await click("data-user-team-roster-action=clear");
  await click("data-user-team-roster-action=all");
  await pin("Exe");await pin("妮夏");await generate();
  const actual=await names();
  assert.equal(new Set(actual).size,8);
  assert(actual.slice(0,4).includes("黑羽") && actual.slice(4).includes("达芙蒂尔"));
  const hints = await page.locator(".user-team-reason-grid").allTextContents();
  assert.match(hints[0],/葬羽冥.+黯星/);
  assert.match(hints[1],/达芙蒂尔.+妮夏援护命中开黯星/);
  assert.match(await page.locator(".user-team-result").last().innerText(),/双将/);
  assert.match(hints[1],/伊洛伊治疗/);
  assert(!actual.includes("绘莉"));
  const stats=page.locator(".user-team-counts");
  assert.equal(await page.locator(".user-team-result").first().locator(".user-result-pill").innerText(),"推荐 3 组");
  assert.doesNotMatch(await route.innerText(),/组可行/);
  await stats.locator("summary").click();
  assert.match(await stats.innerText(),/54 种分队方式.+交换队伍顺序只算一次/);
  const guide=page.locator(".user-team-result").last().locator(".user-team-guide");
  await guide.locator("summary").click();
  assert(await guide.locator(".user-team-source-note p").isVisible());
  await page.reload();
  await generate();
  assert.deepEqual(await names(),actual,"locks and roster survive reload");
  for (const role of ["伊洛伊","哈尼娅","法帝娅","九原","零","曳尔沐","翳","哈索尔","达芙蒂尔"])
    assert.equal(await page.locator('[data-user-team-pin="'+role+'"]').innerText(),"锁定主C");
  for (const role of ["阿德勒","埃德嘉","早雾","绘莉"])
    assert.equal(await page.locator('[data-user-team-pin="'+role+'"]').count(),0);
  await pin("Exe");await pin("妮夏");
  await click("data-user-team-roster-action=clear");await click("data-user-team-roster-action=all");
  for (const name of ["卡厄斯","哈索尔","Exe"]) await click('data-user-team-roster="'+name+'"');
  await pin("残虹");await generate();
  const cores=async()=>page.locator(".user-team-grid .is-core b").allTextContents();
  assert.deepEqual(await cores(),["残虹","真红"]);
  const first=page.locator(".user-team-result").nth(1);
  assert.match(await first.innerText(),/达芙蒂尔[\s\S]*援护破韧/);
  assert.match(await first.innerText(),/优先推荐/);
  assert.match(await first.innerText(),/残虹离场会解除幻境/);
  await stats.locator("summary").click();
  assert.match(await stats.innerText(),/6,523 种分队方式/);
  await click("data-user-team-roster-action=clear");await click('data-user-team-count="1"');
  for(const name of ["达芙蒂尔","残虹","黑羽","灵可"])await click('data-user-team-roster="'+name+'"');
  await generate();assert.deepEqual(await cores(),["残虹"]);
  await pin("达芙蒂尔");await generate();
  assert.deepEqual(await cores(),["达芙蒂尔"]);
  assert.equal((await names()).length,4);
  assert.match(await route.innerText(),/同振满两层后用如响斯应/);
  assert.match(await route.innerText(),/灵可手选达芙蒂尔合击降低暗抗性/);
  assert.match(await page.locator(".user-team-result").innerText(),/残虹[\s\S]*浊燃起手/);
  await pin("达芙蒂尔");await generate();assert.deepEqual(await cores(),["残虹"]);
}

async function checkTriples(page) {
  const click = key => page.locator("[" + key + "]").click();
  const pin = name => click('data-user-team-pin="'+name+'"');
  const count = teamCount => click('data-user-team-count="'+teamCount+'"');
  const generate = () => click("data-user-team-generate");
  const toggle = name => click('data-user-team-roster="'+name+'"');
  const names = () => page.locator(".user-team-grid .user-team-member-copy b").allTextContents();
  const cores = () => page.locator(".user-team-grid .is-core b").allTextContents();
  const locks = () => page.locator("[data-user-team-unpin]").evaluateAll(els=>els.map(e=>e.dataset.userTeamUnpin));
  const save = () => page.evaluate(()=>JSON.parse(localStorage.getItem("keke-user-team-v1")));
  const route = page.locator("#userTeamRoute");
  const validate = async expected => {
    const ids=await names(), leads=await cores();
    assert.equal(ids.length,12);
    assert.equal(new Set(ids).size,12);
    assert.equal(leads.length,3);
    assert.deepEqual(leads.slice(0,expected.length),expected);
    assert.equal(await route.locator("[data-user-team-pair],[data-user-team-candidate]").count(),0);
    assert.equal(await route.locator(".user-team-grid").count(),3);
    assert.equal(await route.locator(".user-team-reason-grid").count(),3);
    assert.equal(await route.locator(".user-team-result .user-section-kicker").filter({hasText:"已指定主C"}).count(),expected.length);
    return ids;
  };
  await click("data-user-team-roster-action=all");
  await count(3);
  assert.equal(await page.locator("#userTeamTitle").innerText(),"自动配队 2.0");
  await generate();
  const first=await validate([]);
  assert.deepEqual(await cores(),["真红","Exe","妮夏"]);
  assert.equal(await route.locator("[data-user-team-triple]").count(),3);
  assert.doesNotMatch(await route.innerText(),/447,799|组可行|推荐双队/);
  const stats=route.locator(".user-team-counts");
  await stats.locator("summary").click();
  assert.match(await stats.innerText(),/379 套不同的四人阵容.+447,799 种分队方式/);
  const next=route.locator('[data-user-team-triple="1"]');
  await next.click();
  assert.notDeepEqual(await validate([]),first);
  assert.equal(await next.getAttribute("aria-pressed"),"true");
  assert(await next.evaluate(el=>el===document.activeElement));
  await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
  assert.equal(await route.locator('[data-user-team-triple="2"]').getAttribute("aria-pressed"),"true");
  await validate([]);
  await pin("达芙蒂尔");await generate();await validate(["达芙蒂尔"]);
  await pin("真红");await generate();await validate(["达芙蒂尔","真红"]);
  await pin("妮夏");await generate();
  const triple=["达芙蒂尔","真红","妮夏"];
  const full=await validate(triple);
  await pin("伊洛伊");
  assert.deepEqual(await locks(),triple,"a fourth lock may not replace one already selected");
  assert.equal((await save()).teamCount,3);
  assert.deepEqual((await save()).pinnedMainCIds,["dafutier","zhenhong","nixia"]);
  await page.reload();await generate();
  assert.deepEqual(await validate(triple),full,"3 locks and the requested count survive a reload");
  for (const width of [1366,900]) {
    await page.setViewportSize({width,height:950});
    await route.locator(".user-team-result").first().scrollIntoViewIfNeeded();
    const overflow=await route.evaluate(el=>[...el.querySelectorAll(".user-team-controls,.user-team-pin-slots,.user-team-candidates,.user-team-result,.user-team-grid,.user-team-reason-grid")]
      .filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className));
    assert.deepEqual(overflow,[],width+"px triple layout");
  }
  await count(2);
  assert.match(await route.locator(".user-team-pin-slots").innerText(),/妮夏.+预留/);
  await generate();
  assert.deepEqual(await cores(),triple.slice(0,2));
  assert(!(await names()).includes("妮夏"));
  await count(1);await generate();
  assert.deepEqual(await cores(),triple.slice(0,1));
  assert.equal(await route.locator(".user-team-pin-slot.is-reserved").count(),2);
  assert(!(await names()).some(n=>triple.slice(1).includes(n)));
  await count(3);await generate();assert.deepEqual(await validate(triple),full);
  await click('data-user-team-unpin="真红"');
  assert.deepEqual(await locks(),["达芙蒂尔","妮夏"]);
  await toggle("达芙蒂尔");
  assert.deepEqual(await locks(),["妮夏"]);
  await generate();assert(!(await validate(["妮夏"])).includes("达芙蒂尔"));
  await click("data-user-team-roster-action=clear");
  for (const name of first.slice(0,11)) await toggle(name);
  await generate();
  assert.match(await route.innerText(),/三队需要 12 名不同角色，当前可用 11 名，还差 1 名/);
  assert.equal((await names()).length,0);
  await toggle(first[11]);await generate();
  assert.deepEqual(new Set(await validate([])),new Set(first));
  await click("data-user-team-roster-action=clear");await count(1);
  await click("data-user-team-roster-action=all");
  for(const n of triple) await pin(n);
  assert.equal((await save()).teamCount,3,"adding a third core selects three teams");
  await page.evaluate(()=>{
    const keep=teamTemplateKnowledge.teams.filter(t=>t.source_core_character_id!=="nixia");
    window.teamGuideStore={all:()=>keep};
  });
  await generate();
  assert.match(await route.innerText(),/没有第三队候选/);
  assert.match(await route.innerText(),/妮夏当前没有可用的带队打法/);
  assert.deepEqual(await locks(),triple);
  assert.equal((await names()).length,0);
  await page.evaluate(()=>{ delete window.teamGuideStore; });
  await click("data-user-team-roster-action=clear");
  await click("data-user-team-roster-action=all");
  const competing=["真红","娜娜莉","伊洛伊"];
  for (const n of competing) await pin(n);
  await generate();
  assert.match(await route.innerText(),/所有三队组合都存在角色冲突/);
  assert.match(await route.innerText(),/如解除伊洛伊的锁定，可由真红、娜娜莉、Exe分别带队/);
  assert.equal((await names()).length,0,"a suggestion must not silently replace a character");
  assert.deepEqual(await locks(),competing);
  assert.deepEqual((await save()).pinnedMainCIds,["zhenhong","nanali","yiluoyi"]);
  await click('data-user-team-unpin="伊洛伊"');await generate();
  await validate(["真红","娜娜莉"]);
  assert.deepEqual(await cores(),["真红","娜娜莉","Exe"],"the third core is automatic after unlocking");
  assert.deepEqual(await locks(),["真红","娜娜莉"]);
}

async function checkEditor(page) {
  await page.goto(pathToFileURL(path.join(root,"index.html")).href+"#team");
  assert(await page.locator("#userTeamRoute").isVisible(),"source preview links can open the team page");
  await page.locator("#userAdminButton").click();
  await page.locator('[data-nav="攻略阵容"]').click();
  const stored=await page.evaluate(()=>window.teamGuideStore.all().map(t=>({id:t.id,core:t.source_core_character_id,active:t.editorial.active,ids:t.member_character_ids})));
  for(const [lead,label] of [["yiluoyi","指定带队"],["dafutier","指定带队"],["canhong","自动配队"]]){
    const row=stored.find(x=>x.active && x.core===lead);
    assert.match(await page.locator('[data-guide-edit="'+row.id+'"]').innerText(),new RegExp(label));
  }
  const specialist=stored.find(x=>x.core==="dafutier" && x.ids.includes("canhong") && x.ids.includes("heiyu"));
  assert(specialist.active);
  await page.locator('[data-guide-edit="'+specialist.id+'"]').click();
  assert.match(await page.locator("#guideMechanics").innerText(),/同振满两层后用如响斯应/);
  const chosen = await page.evaluate(()=>window.teamGuideStore.all().find(t=>
    t.source_core_character_id==="nixia" && t.member_character_ids.includes("heiyu") && t.member_character_ids.includes("dafutier")));
  await page.locator('[data-guide-edit="'+chosen.id+'"]').click();
  const preview=page.locator("#guideMechanics");
  assert.match(await preview.innerText(),/只取伤害较高的一次/);
  assert(await page.locator("#guideOpener").isVisible());
  assert.equal(await page.locator('[name="openerId"] option[value="yiluoyi"]').count(),0);
  await page.selectOption('[name="openerId"]',"dafutier");
  assert.match(await preview.innerText(),/达芙蒂尔.+切妮夏援护命中开黯星/);
  await page.selectOption('[name="nixiaMode"]',"relay");
  assert.match(await preview.innerText(),/心灵的破绽/);
  await page.selectOption('[name="reactionId"]',"cycle_7");
  assert.match(await preview.innerText(),/盈蓄缺少/);
  await page.locator("#guideForm button[type=submit]").click();
  assert.match(await page.locator("#guideError").innerText(),/盈蓄缺少/);
  await page.selectOption('[name="reactionId"]',"cycle_4");
  await page.locator("#guideForm button[type=submit]").click();
  if(await page.locator("#guideDuplicateDialog").isVisible())await page.locator("[data-guide-duplicate-save]").click();
  await page.waitForFunction(id=>window.teamGuideStore.all().find(t=>t.id===id)?.editorial?.nixia_mode==="relay",chosen.id);
  await page.reload();
  const result=await page.evaluate(id=>{
    const row=window.teamGuideStore.all().find(t=>t.id===id);
    userTeamOwnedNames=new Set(row.member_character_ids.map(x=>userTeamNameById[x]));
    return userTeamRecommendPlans("妮夏")[0]?.mechanics;
  },chosen.id);
  assert.equal(result.primary,"黯星");
  assert.equal(result.openerId,"dafutier","persisted manual opener must beat the faster alternate");
  assert.match(result.rotation,/达芙蒂尔.+切妮夏援护命中开黯星/);
  assert.match(result.output,/心灵的破绽/);
}

(async()=>{
  const server=spawn(path.join(root,".venv-ocr/Scripts/python.exe"),["-B","scripts/team_browser_fixture.py"],
    {cwd:root,windowsHide:true,env:{...process.env,PYTHONIOENCODING:"utf-8"}});
  let browser;
  try{
    const port=await new Promise((resolve,reject)=>{
      let text="";
      server.stdout.on("data",p=>{
        text+=p;
        const line=text.match(/^\{"port":\s*(\d+)\}/m);
        if(line)resolve(Number(line[1]));
      });
      server.stderr.on("data",p=>process.stderr.write(p));
      server.once("error",reject);
      server.once("exit",code=>reject(Error("user fixture exited "+code)));
    });
    browser=await chromium.launch({channel:"chrome",headless:true});
    const page=await browser.newPage({viewport:{width:1366,height:950}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(7000);
    await checkPublic(page,"http://127.0.0.1:"+port);
    await checkTriples(page);
    await page.setViewportSize({width:1440,height:1000});
    await checkEditor(page);
    assert.deepEqual(errors,[]);
    console.log("Fresh user build + isolated guide editor passed: manual and default carries, 1/2/3 teams, conflicts, layouts, mechanics and persisted rotation.");
  }finally{
    if(browser)await browser.close();
    server.stdin.end();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
