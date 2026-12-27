// Print-friendly, offline companion to the interactive desktop manual.
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const dir=process.argv[2];
const context={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(dir,'support/guide_lessons.js'),'utf8'),context);
const chapters=context.window.KekeGuideLessons;
const esc=s=>s.replace(/[<>&"]/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[x]));
const write=s=>esc(s).replace(/「[^」]*」/g,match=>'<strong>'+match+'</strong>');
const count=chapters.flatMap(c=>c.pages.flatMap(p=>p.topics)).length;
let page=0;
const inner=chapters.map(({name,route,description,pages})=>{
  const items=pages.map(({heading,topics,drill})=>{
    const n=++page;
    const points=topics.map(({title,text,hint,warn,tags},i)=>`
        <article id="s-${n}-${i+1}" data-tags="${esc(tags||'')}">
          <div><h4>${n}.${i+1}　${write(title)}</h4>
          <a href="preview.html#step-${n}-${i+1}" target="_blank" rel="noopener">看操作位置 ↗</a></div>
          <p>${write(text)}</p><p class="${warn?'warning':'tip'}">${warn?'操作前核对　':'提示　'}${write(hint)}</p>
        </article>`).join('');
    return `<section><h3>${write(heading)}</h3>${points}
      ${drill?`<details><summary>跟着做 · ${esc(drill.name)}</summary><ol>${drill.steps.map(s=>'<li><b>'+write(s.title)+'</b>　'+write(s.text)+'</li>').join('')}</ol></details>`:''}
      </section>`;
  }).join('');
  return `<div class="chapter" id="${route}"><h2>${esc(name)}</h2><small>${esc(description)}</small>${items}</div>`;
}).join('');
const menu=chapters.map((c,i)=>`<a href="#${c.route}"><span>${String(i+1).padStart(2,'0')}</span>${esc(c.name)}</a>`).join('');
const content=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; object-src 'none'">
<title>可可助手 · 使用手册</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f7f7fc;color:#24233d;font:16px/1.75 "Microsoft YaHei UI",system-ui,sans-serif}
main{max-width:1120px;margin:auto;display:grid;grid-template-columns:225px 1fr;gap:40px;padding:36px 24px}
aside{height:max-content;max-height:calc(100vh - 50px);position:sticky;top:24px;overflow:auto}
.brand{display:flex;align-items:center;gap:12px;margin-bottom:16px;font-size:19px}.brand img{width:46px;height:46px;border-radius:12px}
nav{display:grid;gap:4px}a{color:#513cb5;text-decoration:none;font-size:14px}a:hover{text-decoration:underline}nav a{display:flex;gap:14px;padding:8px 14px;border-radius:10px;color:#35304d}
nav a:hover,nav a.active{background:#eae6ff;color:#4938af;text-decoration:none}nav span,small{color:#66607d;font-size:13px}
h1,h2,h3,h4,p{margin:0}h1{font-size:34px;letter-spacing:-.02em}h2{margin-top:30px;font-size:27px}h3{font-size:20px;padding-top:18px;margin-bottom:14px}
h4{font-size:17px}header{padding:24px;background:#efeaff;border-radius:20px}header p{color:#524967;font-size:15px;margin:8px 0 18px}
header a{display:inline-block;padding:8px 16px;border-radius:10px;background:#503dbc;color:white}
.search{display:flex;align-items:center;gap:12px;margin:20px 0 10px}input{flex:1;min-width:0;padding:12px 16px;border:1px solid #d4cfea;border-radius:10px;color:#23203a;font:inherit}
article,details{background:white;padding:20px 24px;border:1px solid #e7e5f2;border-radius:15px;margin-bottom:12px;overflow-wrap:anywhere}
article>div{display:flex;gap:12px;align-items:baseline;justify-content:space-between}article a{flex:none}article p{margin-top:10px}strong{color:#4c3c9d;font-weight:600}
.tip,.warning{background:#f5f4fb;color:#554c6a;border-radius:9px;padding:9px 12px;font-size:14px}.warning{background:#fff1e2;color:#823f1a}
summary{cursor:pointer;font-weight:600;color:#4d36b4}ol{padding-left:24px;margin-bottom:0}li{margin-top:10px}.chapter{scroll-margin-top:20px}
footer{padding:30px 0;font-size:14px;color:#605b79}a.top{display:block;padding:14px}
@media(max-width:780px){main{display:block;padding:18px 14px}aside{position:static;max-height:none;margin-bottom:12px}.brand{margin-bottom:8px}
nav{grid-template-columns:1fr 1fr;gap:0}nav a{padding:6px;gap:8px}nav span{display:none}h1{font-size:26px}article,details,header{padding:16px}
article>div{display:block}.top{display:none!important}}
@media print{body{background:white;font-size:11pt}main{display:block;padding:0}aside,.search,a,details{display:none}article{break-inside:avoid;padding:8pt 0;border:0}h2,h3,h4{break-after:avoid}header{background:none;padding:0}.chapter{break-before:page}.chapter:first-child{break-before:auto}}
</style></head><body id="start">
<main><aside><div class="brand"><img src="support/mint-avatar.png" alt=""><b>可可助手</b></div><nav>${menu}</nav><a class="top" href="#start">回到顶部 ↑</a></aside>
<div><header><h1>使用手册</h1>
<small>${chapters.length} 章 · ${page} 页 · ${count} 项操作说明</small>
<p>第一次使用，从自动配队开始，不用打开游戏。只想查某个功能，可以搜按钮名称，再点“看操作位置”。所有演示都使用示例资料，不会写入账号或操作游戏。</p>
<a href="preview.html" target="_blank" rel="noopener">从头体验点击引导 ↗</a></header>
<label class="search"><input type="search" placeholder="搜按钮、功能或关键词，例如 双暴、切号、毕业率" aria-label="搜索使用手册"><small role="status"></small></label>
<p hidden id="none">没有找到相关条目。可以缩短关键词，或从目录进入。</p>
<div id="book">${inner}</div>
<footer>客户端里可通过侧栏最下方的「使用说明」重新打开教程。首次安装需逐页阅读并点击「已阅读完毕」。本手册的离线预览不会更改客户端阅读状态。<br><a href="#start">回到顶部 ↑</a></footer>
</div></main>
<script>
const input=document.querySelector('input'),all=q=>Array.from(document.querySelectorAll(q));
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\\s/g,'');
const chapters=all('.chapter');
const docs=all('article').map(row=>[row,norm(row.textContent+row.dataset.tags+row.closest('section').querySelector('h3').textContent+row.closest('.chapter').querySelector('h2').textContent)]);
function filter(){
  const terms=input.value.trim().split(/\\s+/).map(norm);
  let found=0;
  for(const [row,text] of docs){row.hidden=!terms.every(t=>text.includes(t)); if(!row.hidden)found++;}
  for(const block of all('section,.chapter'))block.hidden=!block.querySelector('article:not([hidden])');
  for(const details of all('details'))details.hidden=!!input.value.trim();
  document.querySelector('[role=status]').textContent=found+' 项';
  document.querySelector('#none').hidden=found>0;
}
input.oninput=filter;
for(const link of all('nav a,.top'))link.addEventListener('click',()=>{input.value='';filter();});
function mark(){
  let active=chapters.filter(c=>!c.hidden && c.getBoundingClientRect().top<=110).pop();
  for(const link of all('nav a'))link.classList.toggle('active',!!active&&link.hash==='#'+active.id);
}
filter();mark();window.addEventListener('scroll',mark,{passive:true});
</script></body></html>`;
fs.writeFileSync(path.join(dir,'manual.html'),content);
