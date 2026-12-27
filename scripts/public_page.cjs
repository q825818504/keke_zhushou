// A new local HTTP fixture and browser for each UI check. Historical editor
// and team comparisons can select another checkout without sharing profiles.
const {chromium} = require("../desktop/node_modules/playwright");
const {spawn} = require("node:child_process");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname,"..");
const team = "team_browser_fixture.py", guide = "guide_session_server.py";

function start({cwd=root,fixture="check_inventory_browser_server.py",env={},source="build/desktop/public"}={}) {
  const args = ["-B","scripts/"+fixture];
  if (fixture===guide) args.push(source);
  const server = spawn(path.join(root,".venv-ocr/Scripts/python.exe"),args,{
    cwd,windowsHide:true,env:{...process.env,PYTHONUTF8:"1",PYTHONIOENCODING:"utf-8",...env}
  });
  server.stderr.pipe(process.stderr);
  const closed = new Promise(resolve=>server.once("close",resolve));
  const ready = new Promise((resolve,reject)=>{
    server.once("error",reject);
    server.once("exit",code=>reject(Error(fixture+" exited "+code)));
    let output="";
    server.stdout.on("data",chunk=>{
      output+=chunk;
      const match=output.match(/^(?:\{"port":\s*)?(\d+)\}?\r?\n/m);
      if(match) resolve("http://127.0.0.1:"+match[1]);
    });
  });
  return {ready, async stop(){
    if (server.exitCode===null && !server.signalCode) {
      if (fixture===team || fixture===guide) server.stdin.end("\n");
      else server.kill();
    }
    await closed;
  }};
}

async function withPage(run, options={}) {
  const {width=1380,height=900,timeout,locale}=options;
  const local=start(options);
  let browser;
  try {
    const url=await local.ready;
    browser=await chromium.launch({channel:"chrome",headless:true});
    const page=await browser.newPage({viewport:{width,height},locale});
    if(timeout)page.setDefaultTimeout(timeout);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    async function open() {
      await page.goto(url);
      await page.locator(".desktop-sidebar nav svg").first().waitFor();
      if(await page.evaluate(async()=>(await (await fetch("/release/status")).json()).show)){
        await page.locator("#releaseNotesDialog button").first().click();
        await page.locator("#releaseNotesDialog").waitFor({state:"hidden"});
      }
    }
    const result=await run({page,browser,url,open,errors});
    assert.deepEqual(errors,[]);
    return result;
  } finally {
    try { await browser?.close(); }
    finally { await local.stop(); }
  }
}

module.exports=(cwd,run)=>withPage(async({page,browser,url})=>{
  await page.goto(url);
  await page.getByRole("button",{name:"开始使用",exact:true}).click();
  await page.locator("#releaseNotesDialog").waitFor({state:"hidden"});
  return run(page,browser);
},{cwd,fixture:team,timeout:9000,locale:"zh-CN"});

module.exports.start=start;
module.exports.check=(run,opts)=>withPage(run,opts).catch(error=>{console.error(error);process.exitCode=1;});
module.exports.guide=(run,opts)=>module.exports.check(run,{fixture:guide,locale:"zh-CN",...opts});
