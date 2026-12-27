// One ordered walk on first install, plus searchable chapters for later use.
// The contents of each numbered row are visible without opening its example.
window.KekeUserGuide = (() => {
  const chapters = window.KekeGuideLessons;
  const pages = chapters.flatMap(chapter => chapter.pages.map((page, index) => ({...page, chapter, index})));
  const topics = pages.flatMap(page => page.topics.map((topic, index) => ({...topic, page, index})));
  const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');
  const routeOf = route => '[data-user-route="' + route + '"]';
  const clamp = (x, min, max) => Math.max(min, Math.min(x, max));

  // Literal control names always win. For a longer question, also look for
  // consecutive Chinese characters and terms such as OCR, UIDs or P5. Rare
  // terms like “弃置” should outweigh a common word like “装备”.
  let searchIndex;
  function fragments(value) {
    const words=new Set();
    const text=value.normalize('NFKC').toLowerCase().replace(/为什么|怎么办|怎么|怎样|如何|什么|哪里|能不能|可以|还是|需要|请问|是不是|想要|一下|哪个|我想|只想|有没有|知道|我的/g,' ');
    for(const part of text.match(/[a-z0-9]+|[\p{Script=Han}]+/gu) || []) {
      if (/^[a-z0-9]/.test(part)) words.add(part);
      else for(const size of [2,3]) {
        for(let i=0; i<=part.length-size; i++) words.add(part.slice(i,i+size));
      }
    }
    return words;
  }
  function makeIndex() {
    const frequency=new Map();
    const entries=topics.map(item=>{
      const fields=[item.title,item.tags||'',item.brief,item.page.heading,item.text,item.hint,item.page.chapter.name];
      const terms=fragments(fields.join(' '));
      for(const term of terms) frequency.set(term,(frequency.get(term)||0)+1);
      return {item,fields:fields.map(normalize),terms};
    });
    return {entries,frequency};
  }
  function search(query) {
    const words=query.trim().split(/\s+/).map(normalize).filter(Boolean);
    if (!words.length) return [];
    searchIndex ||= makeIndex();
    const {entries,frequency}=searchIndex;
    const tokens=[...fragments(query)].filter(word=>frequency.has(word));
    const fuzzy=normalize(query).length>=3;
    const matches=[];
    for(const {item,fields,terms} of entries) {
      const indexes=words.map(word=>fields.findIndex(field=>field.includes(word)));
      if(indexes.every(index=>index>=0)) {
        const score=indexes.reduce((sum,index)=>sum+fields.length-index,0);
        matches.push({item,score,exact:true});
        continue;
      }
      if(!fuzzy) continue;
      let score=0;
      for(const term of tokens) {
        if(!terms.has(term)) continue;
        const importance=Math.log((entries.length+1)/frequency.get(term));
        const prominent=fields.slice(0,2).some(field=>field.includes(term));
        score+=importance*(term.length>=3?1.5:1)*(prominent?1.4:1);
      }
      if(score>0) matches.push({item,score,exact:false});
    }
    const exact=matches.filter(match=>match.exact);
    const list=exact.length?exact:matches;
    list.sort((a,b)=>b.score-a.score);
    return (exact.length?list:list.filter(hit=>hit.score>=list[0].score*0.28).slice(0,12)).map(hit=>hit.item);
  }

  // Emphasize literal UI labels while keeping all text out of HTML parsing.
  function write(node, text) {
    node.replaceChildren();
    for (const part of text.split(/(「[^」]+」)/)) {
      if (part.startsWith('「')) {
        const label = document.createElement('strong');
        label.textContent = part;
        node.append(label);
      } else node.append(part);
    }
  }

  function create(confirm, decorate) {
    const entry = document.querySelector('#userGuideButton');
    const dialog = document.createElement('dialog');
    dialog.id = 'userGuideDialog';
    dialog.setAttribute('aria-label','可可助手使用说明');
    dialog.innerHTML = `
      <section class="guide-index" hidden>
        <header>
          <img src="mint-avatar.png" alt="">
          <div><h2>使用说明</h2><p>按功能回看，也可以搜按钮名或直接提问。</p></div>
          <button type="button" class="guide-close" aria-label="关闭使用说明">×</button>
        </header>
        <label class="guide-search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <input id="guideSearch" type="search" autocomplete="off" maxlength="160" aria-label="搜索使用说明" placeholder="搜按钮或问题，例如「双暴」「切号」「闪退」">
        </label>
        <div class="guide-list">
          <div class="guide-chapters"></div>
          <div class="guide-results" hidden></div>
        </div>
        <footer><span class="guide-result-count" role="status"></span><button type="button" class="guide-primary">从头演示</button></footer>
      </section>
      <div class="guide-loading" role="status" hidden>正在准备示例…</div>
      <button class="guide-spot" type="button" aria-label="点击高亮区域进入下一步" tabindex="-1" hidden>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 3 21 12 13 14 10 22Z"/></svg>
      </button>
      <section class="guide-card" hidden>
        <header>
          <span class="guide-demo-label">示例</span><span class="guide-label"></span>
          <span class="guide-count"></span><button type="button" class="guide-close" aria-label="关闭演示">×</button>
        </header>
        <progress aria-label="阅读进度"></progress>
        <div class="guide-copy" aria-live="polite"></div>
        <p class="guide-example-error" hidden>示例暂时不可用，请按文字说明查找。</p>
        <p class="guide-error" role="alert" hidden></p>
        <footer>
          <button type="button" class="guide-menu">目录</button>
          <button type="button" class="guide-walk" hidden>跟着做</button>
          <button type="button" class="guide-practice" hidden>练一下</button>
          <button type="button" class="guide-back">上一步</button>
          <button type="button" class="guide-primary"></button>
        </footer>
      </section>`;
    document.body.append(dialog);
    const find = selector => dialog.querySelector(selector);
    const index = find('.guide-index'), list = find('.guide-list'), results = find('.guide-results');
    const chaptersView = find('.guide-chapters'), query = find('#guideSearch');
    const card = find('.guide-card'), spot = find('.guide-spot'), copy = find('.guide-copy');
    const back = find('.guide-back'), next = find('.guide-card .guide-primary'), practice = find('.guide-practice');
    const walk=find('.guide-walk');
    const progress = find('progress'), error = find('.guide-error'), loading = find('.guide-loading');
    const bookmark = 'keke-guide-progress';
    let required = document.documentElement.dataset.guideRequired === 'true';
    let frame, sequence, current, target, savedFocus, saving = false;
    let onClose, closed = Promise.resolve();
    let activePoint = 0, exerciseStep = null;
    const chapterPages = chapter => pages.filter(page=>page.chapter===chapter);

    function open() {
      if (dialog.open) return;
      closed = new Promise(resolve => { onClose = resolve; });
      dialog.setAttribute('closedby', required?'none':'closerequest');
      dialog.showModal();
    }

    function refreshSearch() {
      const term = query.value.trim();
      const matches = term ? search(term) : [];
      results.replaceChildren();
      chaptersView.hidden = !!term;
      results.hidden = !term;
      list.scrollTop = 0;
      find('.guide-result-count').textContent = term ? '找到 ' + matches.length + ' 项说明' :
        chapters.length + ' 章 · ' + pages.length + ' 页 · ' + topics.length + ' 个操作示例';
      for(const topic of matches) {
        const button=document.createElement('button');
        button.type='button';
        button.innerHTML='<small></small><b></b><span></span>';
        button.querySelector('small').textContent=topic.page.chapter.name;
        button.querySelector('b').textContent=topic.title;
        button.querySelector('span').textContent=topic.brief;
        button.onclick=()=>start(chapterPages(topic.page.chapter),topic.page.index,topic.index);
        results.append(button);
      }
      if(term && !matches.length) {
        results.innerHTML='<p>没找到相关说明。试试更短的词，如「锁定」「材料」或「截图」。</p><button type="button">返回全部章节</button>';
        results.querySelector('button').onclick=()=>{query.value='';refreshSearch();query.focus();};
      }
    }
    query.addEventListener('input',refreshSearch);
    query.addEventListener('keydown',event=>{
      if(event.isComposing) return;
      const first=results.hidden?chaptersView.querySelector('button'):results.querySelector('button');
      if(event.key==='Enter') { event.preventDefault(); first?.click(); }
      if(event.key==='ArrowDown') { event.preventDefault(); first?.focus(); }
    });
    for (const chapter of chapters) {
      const button = document.createElement('button');
      button.type = 'button';
      const icon = document.querySelector(routeOf(chapter.route)+' svg') || entry.firstElementChild;
      button.innerHTML = '<span><b></b><small></small></span><em></em>';
      button.prepend(icon.cloneNode(true));
      button.querySelector('b').textContent=chapter.name;
      button.querySelector('small').textContent=chapter.description;
      button.querySelector('em').textContent=chapter.pages.length+' 页';
      button.onclick = () => start(chapterPages(chapter));
      chaptersView.append(button);
    }

    function menu() {
      if (required) return;
      card.hidden = spot.hidden = loading.hidden = true;
      target = null;
      if (frame) frame.hidden = true;
      index.hidden = false;
      if (!dialog.open) {
        query.value='';
        refreshSearch();
        open();
      }
      (savedFocus?.isConnected?savedFocus:query).focus({preventScroll:true});
    }

    function start(items, firstPage=0, point=null) {
      sequence=items;
      current=firstPage;
      if (required) {
        try {
          const read=JSON.parse(localStorage.getItem(bookmark));
          while(current<items.length-1 && read?.[current]===items[current].heading) current++;
        } catch { /* No bookmark: the desktop gate remains in force. */ }
      } else savedFocus=document.activeElement;
      index.hidden=true;
      if (frame) {
        frame.hidden=false;
        showPage(point);
        return;
      }
      loading.hidden=false;
      open();
      frame=document.createElement('iframe');
      frame.inert=true;
      frame.title='操作示例';
      frame.onload=event=>{
        if (!dialog.open || event.currentTarget!==frame) return;
        if(frame.contentDocument?.querySelector('.guide-demo')) decorate(frame.contentDocument);
        loading.hidden=true;
        showPage(point);
      };
      frame.src = 'guide-preview.html';
      dialog.prepend(frame);
    }

    function showPage(detail=null) {
      const page=sequence[current];
      card.hidden=false;
      error.hidden=true;
      find('.guide-label').textContent=page.chapter.name;
      find('.guide-count').textContent=(current+1)+' / '+sequence.length;
      progress.max=sequence.length;
      progress.value=current+1;
      find('.guide-card .guide-close').hidden=find('.guide-menu').hidden=required;
      activePoint=page.chapter.route==='tools' && current===sequence.length-1?page.topics.length-1:0;
      if (detail===null) summary();
      else explain(detail);
      next.focus({preventScroll:true});
      if (required) {
        try {localStorage.setItem(bookmark,JSON.stringify(sequence.slice(0,current).map(item=>item.heading)));}
        catch { /* Persisting completion does not depend on WebView storage. */ }
      }
    }

    function pageActions() {
      const page=sequence[current], last=current===sequence.length-1;
      exerciseStep=null;
      walk.hidden=!page.drill;
      walk.title=page.drill?.name || '';
      practice.hidden=!page.topics.some(t=>t.practice);
      back.disabled=current===0 || saving;
      next.textContent=last?(required?'已阅读完毕':'结束演示'):'下一步';
      spot.disabled=last;
      spot.setAttribute('aria-label',last?'最后一页的示例位置':'点击高亮区域进入下一步');
    }

    function summary(focusPoint=false) {
      const page=sequence[current];
      pageActions();
      copy.innerHTML='<h2></h2><p class="guide-instruction"></p><div class="guide-points"></div>';
      find('.guide-copy h2').textContent=page.heading;
      find('.guide-instruction').textContent=required && current===0 ?
        '点编号看细节，点「跟着做」试操作。逐页读完后点「已阅读完毕」。' :
        '点击任一项，查看对应位置和详细操作';
      page.topics.forEach((topic,i)=>{
        const row=document.createElement('button');
        row.type='button';
        row.className='guide-point';
        row.setAttribute('aria-expanded','false');
        row.classList.toggle('is-current', i===activePoint);
        row.classList.toggle('is-caution', !!topic.warn);
        row.innerHTML='<b></b><span></span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 6 6-6 6"/></svg>';
        row.querySelector('b').textContent=i+1;
        write(row.querySelector('span'), topic.brief);
        row.onclick=()=>explain(i);
        find('.guide-points').append(row);
      });
      showExample(page.topics[activePoint]);
      if(focusPoint) find('.guide-point.is-current').focus({preventScroll:true});
    }

    function detailHeader(number) {
      copy.innerHTML='<div class="guide-detail-nav"><button type="button" class="guide-return">‹ 返回本页</button></div><h2></h2>';
      const link=find('.guide-return');
      link.onclick=()=>summary(true);
      if(number!==undefined) {
        const count=sequence[current].topics.length;
        const nav=link.parentElement;
        const jump=(label,i)=>{
          const button=document.createElement('button');
          button.type='button';
          button.textContent=label;
          button.disabled=i<0||i>=count;
          button.onclick=()=>explain(i);
          return button;
        };
        nav.append(jump('上一项',number-1), (number+1)+' / '+count, jump('下一项',number+1));
      }
      return link;
    }

    function explain(i) {
      const page=sequence[current], topic=page.topics[i];
      pageActions();
      activePoint=i;
      const link=detailHeader(i);
      find('.guide-copy h2').textContent=topic.title;
      const body=document.createElement('p'), tip=document.createElement('p');
      write(body,topic.text);
      tip.className='guide-hint'+(topic.warn?' is-caution':'');
      write(tip,topic.hint);
      copy.append(body,tip);
      showExample(topic);
      link.focus({preventScroll:true});
    }

    // Drills consume only events on the overlay. The inert frame cannot send
    // clicks to an underlying control or move the mandatory reading bookmark.
    function rehearse(i) {
      const drill=sequence[current].drill;
      if (!drill || !drill.steps[i]) return;
      const step=drill.steps[i], last=i===drill.steps.length-1;
      exerciseStep=i;
      practice.hidden=walk.hidden=true;
      detailHeader();
      const label=document.createElement('span');
      label.textContent=drill.name+' · '+(i+1)+' / '+drill.steps.length;
      find('.guide-detail-nav').append(label);
      find('.guide-copy h2').textContent=step.title;
      const text=document.createElement('p'), tip=document.createElement('p');
      write(text,step.text);
      tip.className='guide-hint';
      tip.textContent=last?'演练完成。返回本页继续阅读。':'点高亮处或「模拟点击」看变化。只用示例，不会实际操作。';
      copy.append(text,tip);
      back.disabled=i===0;
      next.textContent=last?'返回本页':'模拟点击';
      spot.disabled=last;
      spot.setAttribute('aria-label',step.title);
      showExample(step);
      next.focus({preventScroll:true});
    }

    function tryQuestion() {
      const page=sequence[current];
      activePoint=page.topics.findIndex(t=>t.practice);
      const topic=page.topics[activePoint], exercise=topic.practice;
      practice.hidden=true;
      detailHeader();
      find('.guide-copy h2').textContent=exercise.question;
      const choices=document.createElement('div'), response=document.createElement('p');
      choices.className='guide-options';
      response.className='guide-response';
      response.textContent='选一个答案试试。这里只练习，不会执行真实操作。';
      response.setAttribute('role','status');
      exercise.choices.forEach((label,i)=>{
        const choice=document.createElement('button');
        choice.type='button';
        choice.textContent=label;
        choice.onclick=()=>{
          const correct=i===exercise.answer;
          for (const button of choices.children) button.setAttribute('aria-pressed',String(button===choice));
          response.dataset.correct=String(correct);
          response.textContent=(correct?'答对了。':'再想一想。')+exercise.reason;
          position();
        };
        choices.append(choice);
      });
      copy.append(choices,response);
      showExample(topic);
      choices.firstElementChild.focus({preventScroll:true});
    }

    function showExample(topic) {
      const route=sequence[current].chapter.route;
      const doc=frame.contentDocument, view=doc?.defaultView;
      target=null;
      if (view?.showGuideExample) {
        try {
          view.showGuideExample(route,topic.scene);
          const panel=doc.querySelector('[data-user-route-panel]:not([hidden])');
          target=panel?.querySelector(topic.target) || doc.querySelector(topic.target);
        } catch (err) { console.warn('使用说明示例不可用',err); }
      }
      const missing=!target?.getClientRects().length;
      find('.guide-example-error').hidden=!missing;
      // The text remains readable even when a future data revision removes a
      // particular sample character, or the local preview fails to load.
      frame.style.visibility=view?.showGuideExample?'':'hidden';
      if(missing) {
        const host=view?.showGuideExample?doc:document;
        target=host.querySelector(routeOf(route)) || host.querySelector('#userGuideButton');
      }
      copy.scrollTop=0;
      spot.hidden=false;
      position();
    }

    function position() {
      if (!target || card.hidden || !dialog.open) return;
      const w=dialog.clientWidth, h=dialog.clientHeight, gap=20, edge=12;
      card.style.removeProperty('--max-guide-height');
      const cw=card.offsetWidth;
      let ch=card.offsetHeight;
      const scroller=target.closest('.bm-filter-body, .main-content');
      target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      let r=target.getBoundingClientRect();
      const horizontal=cw+gap+edge+5;
      const beside=Math.max(r.left,w-r.right)>=horizontal;
      if(scroller) {
        // Leave room for a card above or below the active row, accounting
        // for the end of the page and any independently scrolling picker.
        const bounds=scroller.getBoundingClientRect();
        const first=Math.max(24,bounds.top+6), end=Math.min(h-24,bounds.bottom-6)-r.height;
        const desired=beside ? clamp(r.top,first,end) : (r.top>h/2 ? end : first);
        const room=rect=>Math.max(rect.top,h-rect.bottom);
        const required=ch+gap+edge+5;
        if(r.top<18 || r.bottom>h-18 || (!beside && room(r)<required)) {
          scroller.scrollTop+=r.top-desired;
          r=target.getBoundingClientRect();
          if(!beside && room(r)<required) {
            // A scroll boundary can leave less room on the opposite side.
            const previous=scroller.scrollTop;
            scroller.scrollTop+=r.top-(desired===first?end:first);
            const other=target.getBoundingClientRect();
            if(room(other)<room(r)) scroller.scrollTop=previous;
            else r=other;
          }
        }
      }
      const left=clamp(r.left-5,5,w-12), right=clamp(r.right+5,left+6,w-5);
      const top=clamp(r.top-5,5,h-12), bottom=clamp(r.bottom+5,top+6,h-5);
      const midX=(left+right)/2, midY=(top+bottom)/2;
      Object.assign(spot.style,{left:left+'px',top:top+'px',width:right-left+'px',height:bottom-top+'px'});
      let x=clamp(midX-cw/2,edge,w-cw-edge);
      let y=clamp(midY-ch/2,edge,h-ch-edge);
      if (beside) {
        const after=w-right>=cw+gap+edge;
        x=after?right+gap:left-gap-cw;
        card.dataset.arrow=after?'left':'right';
        card.style.setProperty('--pointer',clamp(midY-y,24,ch-24)+'px');
      } else {
        const free=Math.max(h-bottom,top)-edge-gap;
        if(ch>free) {
          card.style.setProperty('--max-guide-height',Math.max(170,free)+'px');
          ch=card.offsetHeight;
        }
        const below=h-bottom>=top;
        y=clamp(below?bottom+gap:top-gap-ch,edge,h-ch-edge);
        card.dataset.arrow=below?'top':'bottom';
        card.style.setProperty('--pointer',clamp(midX-x,24,cw-24)+'px');
      }
      card.style.left=x+'px';
      card.style.top=y+'px';
    }

    async function advance() {
      if (saving) return;
      if (exerciseStep!==null) {
        if(exerciseStep+1<sequence[current].drill.steps.length) rehearse(exerciseStep+1);
        else {summary();walk.focus({preventScroll:true});}
        return;
      }
      if (current<sequence.length-1) {current++; showPage(); return;}
      if (!required) return dialog.close();
      saving=next.disabled=back.disabled=walk.disabled=true;
      error.hidden=true;
      next.textContent='正在保存…';
      try {
        await confirm();
        try {localStorage.removeItem(bookmark);} catch { /* Optional bookmark. */ }
        delete document.documentElement.dataset.guideRequired;
        required=false;
        dialog.close();
      } catch (err) {
        error.textContent=err.message || '未能保存阅读记录，请重试。';
        error.hidden=false;
        next.textContent='已阅读完毕';
        position();
      } finally {
        saving=next.disabled=back.disabled=walk.disabled=false;
      }
    }

    entry.onclick=menu;
    find('.guide-index .guide-primary').onclick=()=>start(pages);
    find('.guide-menu').onclick=menu;
    for(const button of dialog.querySelectorAll('.guide-close')) {
      button.onclick=()=>{if(!required)dialog.close();};
    }
    practice.onclick=tryQuestion;
    walk.onclick=()=>rehearse(0);
    back.onclick=()=>{
      if(exerciseStep!==null) rehearse(exerciseStep-1);
      else if(current>0){current--;showPage();}
    };
    next.onclick=spot.onclick=advance;

    dialog.addEventListener('cancel',event=>{if(required)event.preventDefault();});
    dialog.addEventListener('keydown',event=>{
      event.stopPropagation();
      if ((required && event.key==='Escape') || (event.repeat && ['Enter',' '].includes(event.key))) event.preventDefault();
      if (!card.hidden && !event.repeat && !event.altKey && !event.ctrlKey) {
        if (event.key==='ArrowLeft') back.click();
        if (event.key==='ArrowRight' && current<sequence.length-1) next.click();
      }
    });
    dialog.addEventListener('close',()=>{
      if (dialog.open) return;
      // Some WebView versions issue a non-cancelable close on repeated Esc.
      // Keep the updater waiting until the explicit confirmation is persisted.
      if(required) {
        dialog.showModal();
        position();
        if(!card.hidden) next.focus({preventScroll:true});
        return;
      }
      frame?.remove();
      frame=target=savedFocus=null;
      card.hidden=spot.hidden=loading.hidden=index.hidden=true;
      onClose?.();
      entry.focus({preventScroll:true});
    });
    window.addEventListener('resize',position);
    if(required)start(pages);
    return { whenClosed:()=>closed };
  }
  return {create};
})();
