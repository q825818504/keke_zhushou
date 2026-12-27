// Browser timings against a fresh public build and a disposable local profile.
// node scripts/benchmark_ui.cjs [checkout] [optional screenshot directory]
const path = require("node:path");
const withTeamPage = require("./public_page.cjs");
const root = path.resolve(__dirname, "..");
const cwd = path.resolve(process.argv[2] || root);
const output = process.argv[3];

withTeamPage(cwd, async (page,browser) => {
  const startup = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const scripts=performance.getEntriesByType("resource").filter(r=>/\.(css|js)$/.test(new URL(r.name).pathname));
    const staticAssets=scripts.filter(r=>!r.name.endsWith("/public-config.js"));
    return {dom:nav.domContentLoadedEventEnd, loaded:nav.loadEventEnd,
      resources:performance.getEntriesByType("resource").length,
      staticCode:staticAssets.reduce((n,r)=>n+r.encodedBodySize,0),
      staticDecoded:staticAssets.reduce((n,r)=>n+r.decodedBodySize,0),
      includingConfig:scripts.reduce((n,r)=>n+r.encodedBodySize,0)};
  });
  const capture = async name => {
    if (!output) return;
    await page.evaluate(() => Promise.all([...document.images].filter(i=>i.offsetWidth && i.loading !== "lazy").map(i=>i.decode().catch(()=>{}))));
    await page.screenshot({path:path.join(output, name+".png"), animations:"disabled"});
  };
  await capture("team");
  const timings = await page.evaluate(async () => {
    const click = selector => document.querySelector(selector).click();
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const stats = samples => {
      samples.sort((a,b)=>a-b);
      return {p50:samples[Math.floor(samples.length/2)], p95:samples[Math.floor(samples.length*.95)]};
    };
    // Measure the synchronous handler separately from style resolution and layout.
    // Give the browser a frame between actions. Do not include Playwright overhead.
    async function measure(action, count=31) {
      const js=[], layout=[];
      for (let i=0; i<count+3; i++) {
        await frame();
        const start=performance.now();
        action(i);
        const end=performance.now();
        document.body.offsetHeight;
        if (i>=3) {js.push(end-start); layout.push(performance.now()-start);}
      }
      return {handler:stats(js), withLayout:stats(layout)};
    }
    click("[data-user-team-roster-action=all]");
    const toggle=() => click('[data-user-team-roster="真红"]');
    const roster=await measure(toggle);
    if (!userTeamOwnedNames.has("真红")) toggle();
    click('[data-user-team-count="3"]');
    const generate=() => click("[data-user-team-generate]");
    await frame();
    const start=performance.now();
    generate();
    const first=performance.now()-start;
    void document.body.offsetHeight;
    const firstWithLayout=performance.now()-start;
    if (document.querySelectorAll(".user-team-grid .user-team-member").length!==12) throw Error("incomplete team");
    document.querySelector(".user-team-candidates").scrollIntoView({block:"center",behavior:"instant"});
    const candidate=await measure(i => click('[data-user-team-triple="'+(i+1)%3+'"]'));
    document.querySelector("[data-user-team-generate]").scrollIntoView({block:"center",behavior:"instant"});
    const repeat=await measure(generate, 15);
    const investment=await measure(()=>click("[data-user-team-investment-toggle]"), 15);
    const solve=await measure(i => {
      // A different ownership set each time. No UI selection cache.
      userTeamOwnedNames=new Set(Object.keys(characterData).filter((_,j)=>j!==i));
      userTeamRecommendTriples();
    }, 21);
    userTeamOwnedNames=new Set(Object.keys(characterData));
    return {roster, first, firstWithLayout, candidate, repeat, investment, solve};
  });
  await page.locator(".user-team-result").first().scrollIntoViewIfNeeded();
  await capture("results");
  const catalog = {};
  for (const [route, search] of [["characters"], ["arc-drives","ArcDrive"], ["cassettes","SkyCurtain"], ["drive-blocks","DriverBlock"]]) {
    await page.locator('[data-user-route="'+route+'"]').click();
    await page.evaluate(() => document.querySelector(".main-content").scrollTop=0);
    await capture(route);
    if (search) catalog[route] = await page.evaluate(async id => {
      const input = () => document.getElementById("user"+id+"Search");
      input().focus();
      const samples=[];
      for(let i=0;i<34;i++) {
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const start=performance.now();
        input().value=i%2?"":"攻击";
        input().dispatchEvent(new Event("input",{bubbles:true}));
        document.body.offsetHeight;
        if (i>=3) samples.push(performance.now()-start);
      }
      return {p50:samples.sort((a,b)=>a-b)[15], focus:input()===document.activeElement};
    }, search);
  }
  console.log(JSON.stringify({browser:browser.version(),startup, ...timings, catalog}, null, 2));
}).catch(error=>{console.error(error); process.exitCode=1;});
