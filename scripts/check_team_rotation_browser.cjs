// Freshly compiled user code and the management preview, with disposable storage.
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"..");

require("./public_page.cjs").check(async ({page,url,errors})=>{
  await page.goto(url);
  await page.getByRole("button",{name:"开始使用",exact:true}).click();
  const press=attr=>page.locator("["+attr+"]").click();
  const route=page.locator("#userTeamRoute");
  const axis=route.locator(".team-axis").first();
  const steps=axis.locator("[data-axis-steps]:visible");
  const modal=page.locator(".team-awake-dialog");
  const tab=name=>modal.getByRole("button",{name,exact:true}).click();
  const choice=n=>modal.locator('[data-awake-panel]:visible [data-user-team-node="'+n+'"]');
  const save=async()=>{await press("data-awake-save");await modal.waitFor({state:"detached"});};
  const saved=id=>page.evaluate(id=>JSON.parse(localStorage.getItem("keke-user-team-v1")).investmentsByCharacterId[id],id);
  const card=name=>page.locator('[data-user-team-roster="'+name+'"]').locator("xpath=ancestor::article");
  const choose=async names=>{
    await press('data-user-team-roster-action="clear"');
    for(const n of names)await press('data-user-team-roster="'+n+'"');
    await press("data-user-team-generate");
  };
  const generate=()=>press("data-user-team-generate");
  const rowOrder=async()=>{
    for (const section of await route.locator(".user-team-result:has(.team-axis)").all()) {
      const grid=await section.locator(".user-team-member-copy b").allTextContents();
      assert.equal(grid.length,4);
      for(const list of await section.locator("[data-axis-steps]").all()){
        const actors=await list.locator(".axis-cast").evaluateAll(nodes=>nodes.map(el=>[
          el.querySelector("strong").textContent,Number(el.querySelector("kbd").textContent)]));
        assert.equal(new Set(actors.map(([n])=>n)).size,4);
        for (const [name,slot] of actors) assert.equal(grid[slot-1],name);
      }
    }
  };
  const testWidth=async width=>{
    await page.setViewportSize({width,height:890});
    const bad=await page.evaluate(()=>[...document.querySelectorAll(".team-axis,.axis-row,.axis-keys,.team-awake-dialog,.awake-body,.team-node,.awake-tabs,.user-team-output,.user-team-controls")]
      .filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(bad,[],width+"px");
  };
  assert.equal(await page.locator("#userTeamTitle").innerText(),"自动配队 2.0");
  assert.equal(await page.evaluate(()=>typeof window.guideRequirementKey),"undefined");
  assert(await page.evaluate(()=>!!window.kekeTeamRatings),"use the desktop precomputed scores");
  await choose(["残虹","安魂曲","灵可","早雾"]);
  await rowOrder();
  assert.match(await steps.innerText(),/入战 100 环合值/);
  assert.match(await steps.locator('[data-axis-actor="lingke"]').innerText(),/共鸣领域[\s\S]+瞬息全频振[\s\S]+100 环合值/);
  await axis.locator('[data-axis-round="1"]').click();
  assert.doesNotMatch(await steps.innerText(),/入战 100 环合值/);
  assert.equal(await axis.locator('[data-axis-round="1"]').getAttribute("aria-pressed"),"true");
  await axis.locator("[data-user-team-awake]").click();
  await tab("灵可");await choice(5).check();await page.keyboard.press("Escape");
  assert.equal((await saved("lingke")).awakenings.length,0);
  await axis.locator("[data-user-team-awake]").click();
  await tab("灵可");await choice(5).check();
  await testWidth(900);
  await tab("早雾");await choice(5).check();
  await save();
  assert.deepEqual((await saved("lingke")).awakenings,["向全频段呼唤爱！"]);
  assert.equal((await saved("lingke")).resonance,1);
  assert.match(await steps.innerText(),/浮空成功/);
  assert.match(await steps.locator('[data-axis-actor="lingke"]').innerText(),/瞬息全频振[\s\S]+无需换人援护[\s\S]+领域/);
  await page.reload(); await generate();
  assert.match(await steps.innerText(),/无需换人援护/);
  await choose(["妮夏","安魂曲","哈尼娅","早雾"]);
  assert.equal(await route.locator(".team-axis").count(),0);
  assert.match(await route.locator(".user-team-output").innerText(),/妮夏.+星坠于初春的雪/);
  await route.locator(".user-team-output [data-user-team-awake]").click();
  await choice(1).check();await save();
  assert.match(await axis.locator(".axis-gates").innerText(),/妮夏.+觉醒 1/);
  assert.match(await steps.innerText(),/入战满思绪[\s\S]+显现惧形[\s\S]+将军消耗[\s\S]+心渊的囚兽/);
  await axis.locator('[data-axis-round="1"]').click();assert.match(await steps.innerText(),/诱发恐惧/);
  await axis.locator("[data-user-team-awake]").click();await tab("妮夏");await choice(1).uncheck();await save();
  assert.equal(await route.locator(".team-axis").count(),0,"changing awakening selection invalidates cached candidates");
  await choose(["安魂曲","残虹","哈尼娅","灵可"]);
  await route.locator(".user-team-output [data-user-team-awake]").click();
  await choice(6).check();await save();
  assert.match(await route.locator(".user-team-output").innerText(),/已装备恶魔的礼物/);
  assert.equal((await saved("anhunqu")).resonance,1);
  await route.locator(".user-team-output [data-user-team-awake]").click();
  await modal.locator("[data-user-team-copy-skill]").check();await save();
  assert.match(await steps.innerText(),/恶魔的礼物[\s\S]+5 秒内切回/);
  assert.doesNotMatch(await steps.innerText(),/起床气加载中/);
  await card("安魂曲").locator("[data-user-team-investment-toggle]").click();
  await card("安魂曲").locator("[data-user-team-signature]").check();await generate();
  assert((await saved("anhunqu")).copiedSkill);
  assert.match(await steps.innerText(),/5 秒内切回/);
  await press('data-user-team-roster-action="all"');
  await generate();
  await route.locator(".user-team-candidate").nth(1).click();
  await axis.locator("[data-user-team-awake]").click();
  await save();
  assert.equal(await route.locator(".user-team-candidate").nth(1).getAttribute("aria-pressed"),"true",
    "preserve a selected plan after adjustment if it is still offered");
  for (const count of [1,2,3]) {
    await press('data-user-team-count="'+count+'"');await generate();
    assert.equal(await route.locator(".team-axis").count(),count);
    for (const b of await route.locator(".user-team-candidate").all()){
      await b.click();await rowOrder();
      assert.equal(await route.locator(".team-axis [data-axis-steps]:visible").count(),count);
    }
    if (count>1) {
      await axis.locator('[data-axis-round="1"]').click();
      assert.equal(await route.locator('.team-axis [data-axis-round="1"][aria-pressed="true"]').count(),1);
    }
  }
  for(const width of [1366,900,640]) await testWidth(width);
  assert.deepEqual(errors,[]);

  // Validate the editor's own save/reload and import paths without contacting a live admin.
  await page.setViewportSize({width:1460,height:1000});
  await page.goto(pathToFileURL(path.resolve(root,"index.html")).href+"#team");
  await page.locator("#userAdminButton").click();
  await page.locator('[data-nav="攻略阵容"]').click();
  const spec=page.locator('[data-guide-edit^="keke-axis-anhunqu"]').first();
  const id=await spec.getAttribute("data-guide-edit");
  assert.match(await spec.innerText(),/有觉醒要求/);
  await spec.click();
  const preview=page.locator("#guideMechanics .team-axis");
  assert.match(await preview.innerText(),/按以下要求预览[\s\S]+恶魔的礼物/);
  await preview.locator('[data-axis-round="1"]').click();
  assert.equal(await preview.locator('[data-axis-steps="1"]').isVisible(),true);
  await page.locator("#guideRequirements summary").click();
  const input=page.locator("#guideRequirements [data-guide-requirement]");
  assert.equal(await page.locator("#guideRequirements input:checked").count(),2);
  await input.nth(2).check();
  assert.match(await preview.innerText(),/冰淇淋在烈阳中融化/);
  await page.locator("#guideForm button[type=submit]").click();
  await page.waitForFunction(id=>window.teamGuideStore.all().find(t=>t.id===id)?.editorial.awakening_requirements?.length===3,id);
  await page.reload();
  assert(await page.evaluate(id=>window.teamGuideStore.all().find(t=>t.id===id).editorial.awakening_requirements.some(r=>r.awakening==="冰淇淋在烈阳中融化"),id));
  assert.deepEqual(errors,[]);
  console.log("Compiled rotations and guide editor passed: per-team rounds, 1/2/3 teams, slots, explicit gates, copy skill, storage, cancel, cache invalidation and responsive layouts.");
},{fixture:"team_browser_fixture.py",timeout:9000,locale:"zh-CN",width:1400,height:1000});
