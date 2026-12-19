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
  assert.match(hints[1],/双将.+失谐/);
  assert.match(hints[1],/伊洛伊治疗/);
  assert(!actual.includes("绘莉"));
  await page.locator(".user-team-guide summary").first().click();
  assert(await page.locator(".user-team-source-note p").first().isVisible());
  await page.reload();
  await generate();
  assert.deepEqual(await names(),actual,"locks and roster survive reload");
}

async function checkEditor(page) {
  await page.goto(pathToFileURL(path.join(root,"index.html")).href+"#team");
  assert(await page.locator("#userTeamRoute").isVisible(),"source preview links can open the team page");
  await page.locator("#userAdminButton").click();
  await page.locator('[data-nav="攻略阵容"]').click();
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
    await page.setViewportSize({width:1440,height:1000});
    await checkEditor(page);
    assert.deepEqual(errors,[]);
    console.log("Fresh user build + isolated guide editor passed: locks, conflicts, joint candidates, layouts, mechanics and persisted rotation.");
  }finally{
    if(browser)await browser.close();
    server.stdin.end();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
