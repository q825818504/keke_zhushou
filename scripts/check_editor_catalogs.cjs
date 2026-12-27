// Compare real editor interactions with a reference checkout in disposable profiles.
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require("../desktop/node_modules/playwright");
const assert=require("node:assert/strict");

async function exercise(browser,checkout) {
  const page=await browser.newPage({viewport:{width:1380,height:900},reducedMotion:"reduce"});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  try {
    await page.goto(pathToFileURL(path.resolve(checkout,"index.html")).href);
    await page.locator("#userAdminButton").click();
    const views=await page.evaluate(()=>{
      const views={};
      for(const [type,key] of [["arc-drives","arcDrive"],["cassettes","skyCurtain"],["drive-blocks","driverBlock"]]){
        showEncyclopediaCategory(type);
        const target=document.querySelector(".catalog-panel:not([hidden])");
        const $=sel=>target.querySelector(sel);
        const save=k=>views[type+"/"+k]={
          text:target.textContent.replace(/\s+/g,""),
          ids:[...target.querySelectorAll(".arc-drive-card")].map(node=>({...node.dataset})),
          fields:[...target.querySelectorAll("input,select,output")].map(el=>el.value),
          active:[...target.querySelectorAll(".is-active")].map(node=>node.textContent)
        };
        const input=$("#"+key+"Search");
        for (const term of ["攻击","xxx",""]){
          input.value=term;
          input.dispatchEvent(new Event("input",{bubbles:true}));
          save("search/"+term);
        }
        const groups=target.querySelectorAll(".catalog-filter-group");
        let seq=0;
        for (const group of groups){
          for (const opt of group.querySelectorAll("button")){
            opt.click();
            save("filter/"+ ++seq);
          }
          group.querySelector("button").click();
        }
        const cards=()=>target.querySelectorAll(".arc-drive-card");
        for(let i=0;i<cards().length;i++){
          cards()[i].click();
          save("selection/"+i);
          for (const sel of ["[data-arc-rank='2']","[data-sky-quality=purple]","[data-driver-quality=blue]"]) $(sel)?.click();
          const slider=$("#driverBlockLevel") || $("#arcDriveLevel");
          if(slider){
            slider.value=slider.type==="range" ? "7":"40";
            slider.dispatchEvent(new Event(slider.type==="range"?"input":"change",{bubbles:true}));
          }
          save("values/"+i);
        }
      }
      showGuideManager();
      let total=0;
      const trials=[];
      for (const [index,term] of ["妮夏","治疗","黑羽","","不存在 789","", "妮夏","黑羽","妮夏"].entries()) {
        const start=performance.now();
        const search=document.getElementById("guideSearch");
        search.value=term;
        search.dispatchEvent(new Event("input",{bubbles:true}));
        void document.body.offsetHeight;
        trials.push(performance.now()-start);
        const cards=[...document.querySelectorAll("[data-guide-edit]")];
        if(!term) total=cards.length;
        views["guide/"+index]=cards.map(btn=>[btn.dataset.guideEdit,btn.textContent]);
      }
      const lookup=document.getElementById("guideSearch");
      lookup.value="";
      lookup.dispatchEvent(new Event("input",{bubbles:true}));
      document.querySelector("[data-guide-select-id]").click();
      const checked=document.querySelector("[data-guide-select-id]:checked").dataset.guideSelectId;
      lookup.value="zzzzzz";
      lookup.dispatchEvent(new Event("input",{bubbles:true}));
      lookup.value="";
      lookup.dispatchEvent(new Event("input",{bubbles:true}));
      if (!total || checked!==document.querySelector("[data-guide-select-id]:checked")?.dataset.guideSelectId)
        throw Error("editor lost a selected record on search");
      return {views,total,median:trials.sort((a,b)=>a-b)[4]};
    });
    assert.deepEqual(errors,[]);
    assert.equal(views.total,828);
    for(const width of [1380,960,768,390]){
      await page.setViewportSize({width,height:860});
      const bad=await page.evaluate(()=>{
        const main=document.querySelector(".main-content");
        return ["arc-drives","cassettes","drive-blocks","characters","guide"].filter(key=>{
          if(key==="characters")showRoleManagement();
          else if(key==="guide")showGuideManager();
          else showEncyclopediaCategory(key);
          return main.scrollWidth>main.clientWidth+1;
        });
      });
      if(checkout===path.resolve(__dirname,".."))assert.deepEqual(bad,[],width+" wide: "+bad.join());
    }
    console.log(Object.keys(views.views).length,"editor states,",views.total,"guides, median search + layout",views.median.toFixed(2),"ms");
    return views.views;
  } finally {await page.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    const base=process.argv[2] && await exercise(browser,process.argv[2]);
    const now=await exercise(browser,path.resolve(__dirname,".."));
    if (base) {
      assert.deepEqual(Object.keys(now),Object.keys(base));
      for (const key in now)assert.deepEqual(now[key],base[key],key);
      console.log("Editor reference matches.");
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
