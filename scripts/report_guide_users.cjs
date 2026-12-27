// Build an auditable local comparison. No server, CDN, analytics or account data.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const dir=path.join(root,'artifacts/user-guide');
const read=file=>fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
const json=file=>JSON.parse(read(file));
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const old=json(path.join(dir,'control.json'));
const current=json(path.join(dir,'optimized.json'));
const layout=json(path.join(root,'build/guide-audit/checks.json'));
const flows=json(path.join(root,'build/guide-workflows.json'));
const regression=json(path.join(root,'build/guide-regression-final.json'));
const bank=require('./guide_tasks.cjs');
assert.equal(bank.length,100);
assert.equal(old.taskHash,current.taskHash);
assert.equal(current.taskHash,hash(require.resolve('./guide_tasks.cjs')));
assert.equal(old.testHash,current.testHash);
assert.equal(current.testHash,hash(require.resolve('./simulate_guide_users.cjs')));
for (const [file,digest] of Object.entries(current.assets)) {
  assert.equal(digest,hash(path.join(root,'build/desktop/public',file)),file+' changed after simulation');
}
assert.equal(hash(path.join(dir,'optimized/support/guide_lessons.js')),current.assets['guide_lessons.js']);
assert.equal(layout.length,12);
assert.equal(current.rows.length,bank.length);
assert.equal(old.rows.length,bank.length);
const context={window:{}};
vm.runInNewContext(read(path.join(root,'desktop/guide_lessons.js')),context);
const chapters=context.window.KekeGuideLessons;
const pages=chapters.flatMap(c=>c.pages);
const topicCount=pages.reduce((n,p)=>n+p.topics.length,0);
const drills=pages.filter(p=>p.drill);
const steps=drills.reduce((n,p)=>n+p.drill.steps.length,0);
const quiz=pages.flatMap(p=>p.topics).filter(t=>t.practice).length;
const count=pages.length+topicCount+steps+quiz*2;
assert(layout.every(l=>l.checked===count && l.drills.length===steps));
const e=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const detail=key=>{
  const [n,i]=String(key).split('.').map(Number);
  return pages[n-1]?.topics[i-1];
};
const a=old.summary,b=current.summary;
const metrics=[
  ['首次引导无意外退出','uninterrupted'],['完成确认','completed'],['重开无需再读','reopened'],
  ['按章回看','replay'],['必读正文包含要点','overview'],['找到要点并对准控件','demonstrated'],
  ['同一画面有答案和高亮','single'],['发生遮挡或裁切的会话','layoutProblems'],
  ['意外业务请求的会话','unsafe']
];
const options=(key)=>[...new Set(current.rows.map(row=>row[key]))].map(item=>`<option>${e(item)}</option>`).join('');
const cases=current.rows.map((r,i)=>{
  const base=old.rows[i];
  assert.equal(r.id,bank[i].id);
  assert.equal(r.question,bank[i].question);
  assert.equal(base.question,r.question);
  assert.equal(base.behaviour,r.behaviour);
  assert.equal(base.viewport,r.viewport);
  const step=r.questionRankStep||r.searchRankStep||r.evidence.at(-1);
  const t=detail(step);
  const pass=r.completed&&r.reopened&&r.replay&&r.single&&!r.errors.length&&!r.unexpectedRequests.length&&!r.overlap.length&&!r.clipped.length;
  const flags=[base.demonstrated?'有图文':base.explained?'只有要点':'信息不足'];
  if(base.interruptions.length)flags.push('中途退出');
  if(base.clipped.length||base.overlap.length)flags.push('布局异常');
  const rank=n=>n?'第 '+n+' 条':'前三未命中';
  const link=t?`<a class="view" href="optimized/preview.html#step-${step.replace('.','-')}" target="_blank" rel="noopener">看示例 ${step} ↗</a>`:'未定位';
  return `<article data-chapter="${e(r.chapter)}" data-mode="${e(r.behaviour)}" data-before="${base.demonstrated?'yes':'no'}">
    <span class="serial">${String(i+1).padStart(2,'0')}</span>
    <details><summary>${e(r.question)} <small>${e(r.chapter)} · ${e(r.behaviour)} · ${e(r.viewport)}</small></summary>
    <div class="answer">${t?`<b>${e(t.title)}</b><p>${e(t.text)}</p><p>${e(t.hint)}</p>`:'无匹配示例'}
    <small>旧版命中页码 ${base.explained?e(base.evidence.join('、')):'未覆盖'} · 新版关键词「${e(r.query)}」${rank(r.searchRank)} · 整句提问${rank(r.questionRank)}</small>
    <small>演练 ${r.walks} 组 · 练习反馈 ${r.quiz} 组 · 异常请求 ${r.unexpectedRequests.length} 次</small></div></details>
    <span class="before">${flags.join('<br>')}</span><span class="${pass?'pass':'flag'}">${pass?'通过':'待复核'}</span>
    ${link}</article>`;
}).join('');
const totalViews=layout.reduce((n,l)=>n+l.checked,0);
const issues=layout.reduce((n,l)=>n+l.problems.length,0);
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="connect-src 'none'; object-src 'none'">
<title>可可助手 · 新手教程验证报告</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f6fc;color:#21203c;font:15px/1.6 "Microsoft YaHei UI",system-ui,sans-serif}
main{width:min(1140px,94%);margin:38px auto}h1,h2,p{margin:0}h1{font-size:clamp(25px,3vw,34px);letter-spacing:-.03em}
header{display:flex;align-items:center;gap:14px;margin:0 0 24px}header img{width:56px;height:56px;border-radius:16px}
header div{flex:1}header a,.view{border-radius:10px;text-decoration:none;padding:10px 14px;font-weight:600;background:#5340c3;color:white}
h2{font-size:20px;margin:22px 0 12px}small,.note,.before,footer{font-size:13px;color:#665f77}small{display:block;margin-top:4px;font-weight:400}
.nums{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}.nums div,.panel,details.method{background:white;border:1px solid #e6e3f0;border-radius:17px;overflow:hidden}
.nums div{padding:18px 20px;color:#514861}.nums b{font-size:30px;display:block;color:#4333a5;line-height:1.5}
.note{border-left:3px solid #9688ee;padding:4px 12px;margin:18px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:18px 0}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:right;padding:8px 15px;border-bottom:1px solid #f1f0f7}th{background:#f1effb;color:#504477}th:first-child,td:first-child{text-align:left}tr:last-child td{border:0}
td:last-child{font-weight:600}.flow{padding:16px 20px}.flow h2{margin:0 0 12px}.flow ul{padding-left:18px;font-size:14px;margin:0}.flow li{margin:6px 0}.flow li::marker{color:#5543bb}
.filters{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:15px}input,select,button{font:inherit;font-size:14px;border:1px solid #d8d3ec;background:#fff;color:inherit;border-radius:9px;padding:9px 12px}input{flex:1;min-width:175px}button,summary{cursor:pointer}
.row,article{display:grid;grid-template-columns:38px 1fr 100px 65px 125px;gap:12px;align-items:center;padding:14px 18px;border-top:1px solid #efedf6}
.row{background:#f5f3ff;padding-block:9px;color:#534975;font-size:13px}article[hidden]{display:none}article:hover{background:#fcfbff}
summary{font-weight:600}summary::marker{color:#937fdd}summary small{padding-left:16px}.serial{font-size:14px;color:#77728a;font-variant-numeric:tabular-nums}
.pass,.flag{font-weight:600;font-size:14px;color:#147258}.flag{color:#9a4211}.view{font-size:13px;text-align:center;padding:8px 3px;color:#4c38b7;background:#eeeaff}.view:hover{background:#dfd7ff}
.answer{padding:16px;border-radius:10px;background:#f4f2fc;margin:12px 0 0}.answer p{margin:8px 0}.method{padding:15px 18px;margin-top:16px;font-size:14px}.method p{margin-top:10px}
footer{padding:18px 0;overflow-wrap:anywhere}code{font:12px Consolas,monospace;overflow-wrap:anywhere}footer a{color:#5441bb;margin-right:18px}
@media(max-width:850px){.grid{grid-template-columns:1fr}.nums{grid-template-columns:repeat(2,1fr)}header{flex-wrap:wrap}header img{display:none}header a{padding:8px}.row{display:none}article{grid-template-columns:28px 1fr 110px;gap:6px}article details{grid-column:2/-1}article .before{grid-column:2}.pass,.flag{grid-column:3;grid-row:2}.view{grid-column:3;grid-row:3}}
</style></head><body><main>
<header><img src="optimized/support/mint-avatar.png" alt=""><div><h1>可可助手 · 新手教程验证报告</h1><small>v1.18 用户版对照 · 100 道固定问题 · 10 种使用习惯</small></div>
<a href="optimized/preview.html" target="_blank" rel="noopener">体验首次引导 ↗</a></header>
<div class="nums"><div>无意外退出<b>${b.uninterrupted} / 100</b><small>旧版 ${a.uninterrupted} 次</small></div>
<div>要点与操作位置匹配<b>${b.single} / 100</b><small>相同画面，旧版 ${a.single} 题</small></div>
<div>整句搜索首条命中<b>${b.questionFirst} / 100</b><small>关键词首条命中 ${b.first} 题</small></div>
<div>布局与示例检查<b>${totalViews.toLocaleString('en-US')}</b><small>${layout.length} 种窗口 · ${issues} 个异常</small></div></div>
<p class="note">每道题启动独立浏览器和临时本机资料。脚本按预设操作检查流程、文字要点与控件位置。开发时用同一题库修订了教程和搜索词，成绩只反映这组回归用例，无法衡量真人的阅读理解或其他提问的成功率。</p>
<div class="grid"><section class="panel"><table><thead><tr><th>相同题库下的检查项</th><th>v1.18</th><th>优化版</th></tr></thead><tbody>${metrics.map(([label,k])=>`<tr><td>${label}</td><td>${a[k]}</td><td>${b[k]}</td></tr>`).join('')}</tbody></table></section>
<section class="panel flow"><h2>正常界面实操 · ${flows.checks.length} 项</h2><ul>${flows.checks.map(x=>`<li>${e(x)}</li>`).join('')}</ul><small>使用隔离的本地数据，未连接真实游戏或账号。</small></section></div>
<details class="method"><summary>检查方法、窗口尺寸与复测依据</summary>
<p>每组相同操作习惯覆盖 10 道题。每次顺序阅读、尝试确认、重新打开、按章回看和检查对应例子。中途退出、返回、连续 Esc、窗口缩放、保存失败均有单独的测试路径。旧版意外退出后重新加载，继续检查剩余页面。旧版没有手册搜索功能。</p>
<p>必读要点按同一章内至多相邻两页合并匹配。同一画面命中要求所有预设关键词规则通过，目标控件与高亮框交集不低于较小区域的 60%。旧版动画会使瞬间的位置判定有所波动，表内使用同一脚本的最近一轮实测。搜索只检查前三项，显示文本和实际位置必须同时满足。</p>
<p>新版 ${chapters.length} 章 ${pages.length} 页，${topicCount} 条操作说明，${drills.length} 组演练共 ${steps} 步，${quiz} 道双选练习均检查两种反馈。${b.walked} 个会话完成所在章的演练，${b.quiz} 个会话还验证了所在章的答题反馈。答题由程序选项和重试，不计算理解率。</p>
<p>每种窗口尺寸检查 ${count} 个画面，覆盖 ${layout.map(l=>l.format).join('、')}。测试另外检查了嵌套滚动区、按钮可见性、高亮漂移、外部请求和演练返回后的阅读进度。</p>
<p>附加检查 ${regression.filter(x=>x.code===0).length} / ${regression.length} 通过。${regression.map(r=>e(r.check)+' ('+r.code+')').join(' · ')}</p>
<p>题库 SHA-256 <code>${current.taskHash}</code><br>脚本 SHA-256 <code>${current.testHash}</code><br>课程 SHA-256 <code>${current.assets['guide_lessons.js']}</code></p></details>
<h2>逐题复核</h2><p class="note">点问题展开回答。点“看示例”打开离线演示里的对应位置，编号按“页码.操作项”排列。正式安装没有通过链接跳读的入口。</p>
<section class="panel"><div class="filters">
<input id="q" type="search" aria-label="搜索题目与答案" placeholder="输入问题或按钮名">
<select id="chapter" aria-label="章节"><option value="">全部章节</option>${options('chapter')}</select>
<select id="mode" aria-label="使用习惯"><option value="">全部使用习惯</option>${options('behaviour')}</select>
<select id="before" aria-label="对照结果"><option value="">全部对照结果</option><option value="no">旧版未同时命中</option><option value="yes">旧版已有图文</option></select>
<button id="clear">重置</button><span role="status" id="matches"></span></div>
<div class="row"><span>序号</span><span>新人问题</span><span>旧版情况</span><span>新版</span><span>操作位置</span></div>
${cases}</section>
<footer><a href="control.json">v1.18 原始记录</a><a href="optimized.json">优化版原始记录</a>临时窗口与演示资料已隔离</footer>
</main><script>
const fields=[...document.querySelectorAll('.filters input,.filters select')];
const rows=[...document.querySelectorAll('article')];
function refresh(){
  const [text,chapter,mode,before]=fields.map(el=>el.value.toLowerCase().trim());
  for (const row of rows) {
    row.hidden=!!(text&&!row.textContent.toLowerCase().includes(text) || chapter&&row.dataset.chapter.toLowerCase()!==chapter ||
      mode&&row.dataset.mode.toLowerCase()!==mode || before&&row.dataset.before!==before);
  }
  document.querySelector('#matches').textContent=rows.filter(r=>!r.hidden).length+' 题';
}
fields.forEach(el=>el.addEventListener('input',refresh));
document.querySelector('#clear').onclick=()=>{fields.forEach(el=>el.value='');refresh();};
refresh();
</script></body></html>`;
const file=path.join(dir,'report.html');
fs.writeFileSync(file,html);
console.log('Verified paired test hashes, wrote',current.rows.length,'questions and',totalViews,'layout checks to',file);
