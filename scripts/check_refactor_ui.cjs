// node scripts/check_refactor_ui.cjs [optional path to original checkout]
// Tests the real desktop client in a fresh profile, without contacting a game.
const assert = require("node:assert/strict");
const path = require("node:path");
const withTeamPage = require("./public_page.cjs");
const root = path.resolve(__dirname,"..");

async function catalog(page) {
  return page.evaluate(() => {
    const views={};
    function record(name,node) {
      views[name] = {
        text:node.textContent.replace(/\s+/g,""),
        controls:[...node.querySelectorAll("input,select")].map(el=>[el.type,el.value,el.min,el.max,el.checked]),
        images:[...node.querySelectorAll("img,image")].map(img=>img.getAttribute("src") || img.getAttribute("href"))
      };
    }
    showUserRoute("characters");
    for (const name of Object.keys(characterData)) {
      applyCharacter(name,{silent:true,skipUserRail:true});
      record(name,$("#userHeroCard"));
      for (const btn of $$("[data-user-tab]")) {
        userActiveTab=btn.dataset.userTab;
        renderUserTabPanel(activeKnowledge);
        record(name+"/"+userActiveTab,$("#userTabPanel"));
      }
    }
    for (const [route,attr] of [["arc-drives","arc-drive-id"],["cassettes","sky-curtain-id"],["drive-blocks","driver-block-id"]]) {
      showUserRoute(route);
      const panel=$('[data-user-route-panel="'+route+'"]');
      const cards=()=>$$("[data-user-"+attr+"]",panel);
      for(const [i] of cards().entries()) {
        cards()[i].click();
        const key=route+"/"+i;
        record(key,panel);
        if (route==="arc-drives") {
          const level=$("[data-user-arc-level]",panel);
          level.value="40";
          level.dispatchEvent(new Event("change",{bubbles:true}));
          $("[data-user-arc-rank='2']",panel)?.click();
          record(key+"/40",panel);
        } else {
          const q=route==="cassettes"?"sky":"driver";
          for(const quality of ["gold","purple","blue"]) {
            $('[data-user-'+q+'-quality="'+quality+'"]',panel).click();
            const slider=$("[data-user-driver-level]",panel);
            if(slider) {
              slider.value="7";
              slider.dispatchEvent(new Event("input",{bubbles:true}));
            }
            record(key+"/"+quality,panel);
          }
        }
      }
    }
    showUserRoute("team");
    $("[data-user-team-roster-action=all]").click();
    for(const count of [1,2,3]) {
      $('[data-user-team-count="'+count+'"]').click();
      $("[data-user-team-generate]").click();
      for (let i=0;i<3;i++) {
        $$(".user-team-candidate")[i]?.click();
        record("team/"+count+"/"+i,$("#userTeamRoute"));
      }
      for (const action of ["open","close"]) {
        $("[data-user-team-investment-toggle]").click();
        record("team/"+count+"/"+action,$("#userTeamRoute"));
      }
    }
    return views;
  });
}

async function gestures(page) {
  const navigate = key => page.locator('[data-user-route="'+key+'"]').click();
  await page.emulateMedia({reducedMotion:"no-preference"});
  const animated=await page.evaluate(()=>{
    showUserRoute("characters");
    return document.getElementById("userCharactersRoute").getAnimations().some(a=>a.playState==="running");
  });
  assert(animated,"route change should give immediate feedback");
  const segments=await page.evaluate(async()=>{
    const nav = document.querySelector("#userTabNav");
    const labels = [...nav.querySelectorAll("button")];
    const initial = labels.map(b=>b.offsetLeft);
    for (const i of [1,4,2,3,4]) {
      labels[i].click();
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    const moving=nav.getAnimations({subtree:true}).some(a=>a.transitionProperty==="translate");
    const fixed=labels.every((b,i)=>b.offsetLeft===initial[i]);
    return {fixed,moving,active:nav.querySelector(".is-active").dataset.userTab};
  });
  assert.deepEqual(segments,{fixed:true,moving:true,active:"cultivation"});
  // Hold a real effect so it cannot finish by itself while preferences change.
  await page.evaluate(()=>{
    const panel=document.getElementById("userTabPanel");
    revealChange(panel);
    panel.revealAnimation.pause();
  });
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.waitForFunction(()=>document.getElementById("userTabPanel").revealAnimation.playState==="idle");
  await page.locator('[data-user-tab="overview"]').click();
  assert.equal(await page.locator("#userTabNav").evaluate(n=>n.getAnimations({subtree:true}).length),0);
  await navigate("arc-drives");
  assert.equal(await page.locator("#userArcDriveRoute").evaluate(n=>n.getAnimations().length),0);
  for (const [route,key] of [["arc-drives","ArcDrive"],["cassettes","SkyCurtain"],["drive-blocks","DriverBlock"]]) {
    await navigate(route);
    const input=page.locator("#user"+key+"Search");
    await input.fill("");
    const cards=page.locator("#user"+key+"Route .user-library-card");
    const size=await cards.count();
    await input.pressSequentially("Abc404");
    assert.equal(await input.inputValue(),"Abc404");
    assert(await input.evaluate(n=>n===document.activeElement && n.selectionStart===6));
    assert.equal(await cards.count(),0);
    await input.fill("");
    assert.equal(await cards.count(),size);
    await cards.nth(1).focus();
    await page.keyboard.press("Enter");
    assert.equal(await cards.nth(1).getAttribute("aria-pressed"),"true");
    assert(await cards.nth(1).evaluate(n=>n===document.activeElement));
  }
  await navigate("characters");
  const centered=()=>page.evaluate(()=>{
    const a=document.querySelector("#userCharacterCarouselViewport").getBoundingClientRect();
    const b=document.querySelector(".user-character-card.is-active").getBoundingClientRect();
    return Math.abs(a.left+a.width/2-b.left-b.width/2);
  });
  const before=await page.evaluate(()=>selectedCharacter);
  const count=await page.evaluate(()=>Object.keys(characterData).length);
  await page.evaluate(n=>{
    for(let i=0;i<n;i++) document.querySelector('[data-user-carousel="next"]').click();
  },count);
  assert.equal(await page.evaluate(()=>selectedCharacter),before);
  assert(await centered()<1,"carousel seam");
  const box=await page.locator("#userCharacterCarouselViewport").boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2-160,box.y+box.height/2,{steps:9});
  await page.mouse.up();
  assert.notEqual(await page.evaluate(()=>selectedCharacter),before);
  assert(await centered()<1,"carousel drift after drag");
  for(const width of [1440,1120,900,768,640,390,320]) {
    await page.setViewportSize({width,height:850});
    assert(await centered()<1,"carousel drift at "+width);
    const overflow=await page.evaluate(()=>{
      const result=[];
      for(const route of ["team","arc-drives","cassettes","drive-blocks","characters"]){
        showUserRoute(route);
        const main=document.querySelector(".main-content");
        for(const tab of route==="characters"?["overview","skills","constellation","build","cultivation"]:[""]) {
          if(tab){userActiveTab=tab;renderUserTabPanel(activeKnowledge);}
          if(main.scrollWidth>main.clientWidth+2) result.push([route,tab,main.scrollWidth,main.clientWidth]);
        }
      }
      return result;
    });
    assert.deepEqual(overflow,[],"horizontal overflow at "+width+" "+JSON.stringify(overflow));
  }
}

(async()=>{
  const baseline=process.argv[2] && await withTeamPage(path.resolve(process.argv[2]),catalog);
  await withTeamPage(root,async page=>{
    const current=await catalog(page);
    if (baseline) {
      assert.deepEqual(Object.keys(current),Object.keys(baseline));
      for(const key in current) assert.deepEqual(current[key],baseline[key],key);
    }
    console.log(Object.keys(current).length,baseline?"views match the reference checkout":"views rendered");
    await gestures(page);
    console.log("Keyboard focus, continuous search, motion preferences, dragging, wraparound and seven viewport widths passed.");
  });
})().catch(error=>{console.error(error);process.exitCode=1;});
