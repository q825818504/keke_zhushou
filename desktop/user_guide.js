// A chapter can be replayed on its own. The first-install walk always uses
// every chapter, in order, and has no chapter picker or dismissal action.
window.KekeUserGuide = (() => {
  const step = (target, title, text, hint, example) => ({target, title, text, hint, example});
  const chapters = [
    {
      route: 'team', name: '自动配队 2.0', description: '选角色、锁主C、看候选',
      steps: [
        step('[data-user-route="team"]', '先试着组一支队伍',
          '点击高亮区域或「下一步」继续。配队和查图鉴都能直接用，想用自己的装备配装时再读取数据。',
          '这里只做演示，不会改动账号或游戏。首次使用请读到最后，点击「已阅读完毕」。', 'empty'),
        step('[data-user-team-roster-action="all"]', '点「全部纳入」试试',
          '先用所有角色演示。平时点头像就能添加或移除角色，点「清空角色池」可以重新选。',
          '一队需要 4 名不同角色。先选你实际拥有的角色，结果才用得上。', 'empty'),
        step('.guide-example-core', '谁来打主力？',
          '点「养成」填共鸣等级、勾选专属弧盘。想指定主力输出，就按队伍顺序点「锁定主C」，最多锁 3 人。',
          '没锁的位置由助手选。减少队数会预留多出的主C，点锁定栏里的名字可解除。', 'details'),
        step('[data-user-team-generate]', '选择队数，生成候选',
          '选 1、2 或 3 队，再点「生成候选」。跨队不能重复用人，组两队至少要 8 人，三队要 12 人。',
          '没有完整阵容时，按提示补充角色、解除主C锁定或减少队数。', 'all'),
        step('.user-team-candidates', '比较方案，看看怎么打',
          '切换候选，往下看每个人的分工、环合起手、输出时机和生存保障。多队时切换的是整组阵容。',
          '助手会参考技能配合与养成情况，排名不代表实测伤害。', 'results')
      ]
    },
    {
      route: 'characters', name: '角色', description: '技能、命座、推荐配装与养成',
      steps: [
        step('.user-character-toolbar', '查你想培养的角色',
          '输入名字，或在下方左右拖动头像并点选。先从「概览」看定位，再到「技能」展开卡片，切换等级对比倍率。',
          '「命座」列出觉醒和共鸣各节点的效果。', 'overview'),
        step('#userTabNav', '先看图鉴推荐，再决定怎么配',
          '点「配装」看推荐弧盘、空幕和主副属性的优先级。终端摆法图里的编号对应每块驱动，可对照形状和型号摆放。',
          '这里展示参考搭配。要从自己背包里挑装备，用侧栏的「角色配装」。', 'build'),
        step('.user-level-range-control', '算一算要准备的材料',
          '在「养成」拖动角色目标等级，再分别选技能目标等级。下方会按目标重新汇总材料和数量。',
          '可以先调低目标，看看下一阶段需要准备什么。', 'cultivation')
      ]
    },
    {
      route: 'arc-drives', name: '弧盘', description: '查等级属性与调弧效果',
      steps: [
        step('.arc-rank-select', '对比不同调弧等级',
          '搜弧盘名称、类型或效果，点选卡片。上方「等级」控制基础属性，这排 R1 至 R5 按钮用来比较调弧效果。',
          '例如先选当前等级，再点下一级调弧，看看被动效果会变多少。')
      ]
    },
    {
      route: 'cassettes', name: '空幕', description: '四件套形状、获取途径和词条',
      steps: [
        step('.cassette-required-grid', '凑齐四件套需要哪些形状？',
          '搜名称、效果或属性，点选套装。按「套装搭配」找齐四种指定形状，重复形状不能补缺。再看两件套和四件套的触发条件。',
          '可切换金、紫、蓝品质图片，往下查获取途径和可能出现的主副属性。')
      ]
    },
    {
      route: 'drive-blocks', name: '驱动块', description: '筛型号、查形状与强化数值',
      steps: [
        step('.driver-block-level-control', '预览驱动块强化后的属性',
          '按Ⅱ、Ⅲ、Ⅳ型筛选，也可以搜形状或副属性。选中驱动块，切换品质，再拖动「强化」滑杆查看固定主属性的变化。',
          '随机副属性池列出可能出现的词条，实际结果以你拿到的装备为准。')
      ]
    },
    {
      route: 'vision', name: '读取数据', description: '截图识别、扫描和 DLL 原生读取',
      steps: [
        step('#visionMode', '从一张装备截图开始',
          '在「采集方式」选「截图识别 / 文件夹导入」。填截图所属的游戏 UID（8–20 位数字），选图片或文件夹，再点「开始识别 / 扫描」。',
          '截图识别也叫 OCR，只能读到图里显示的信息。使用 OCR 无需启用风险模式。', 'offline'),
        step('#visionCount', '想扫整个装备列表？',
          '打开游戏装备背包。鼠标或手柄全量扫描要填当前筛选后的件数，NEW 增量扫描只扫新增。确认 UID 后开始，3 秒内切回游戏。',
          '手柄需虚拟手柄驱动。F8 停止采集并继续识别已截图的部分，「停止全部」结束任务。', 'mouse'),
        step('.inventory-browser-head', '检查扫描结果',
          '每批截图单独保存。可查看原图、识别原文和诊断，重试失败图片，或从「历史扫描」找回之前的批次。',
          '可打开截图文件夹、导出识别批次，或点「查看背包结果」核对装备。', 'offline'),
        step('.inventory-native-head', '需要直接读取游戏时',
          '「DLL 原生读取」能读取装备、角色、材料、队伍和环境。组件会在游戏进程内运行，可能影响流畅度，游戏更新后也可能失效。',
          '请单独阅读风险提示，自行决定是否开启。风险模式仅本次运行有效，关闭开关不会移除组件。', 'native'),
        step('#readComponents .inventory-actions', '检查组件，再读取数据',
          '先退出游戏，检测或浏览游戏目录，点「检测环境」。决定使用且已开启风险模式后再部署。用原启动器登录，点「读取所有数据」自动匹配 UID。',
          '若闪退，请先退出游戏，核对目录并移除助手部署的组件。移除无需开启风险模式。', 'native')
      ]
    },
    {
      route: 'inventory', name: '背包数据', description: '切换 UID、核对记录、导出与删除',
      steps: [
        step('.inventory-account-picker-label', '先核对账号，再选记录',
          '在「账号资料」切换 UID，可给小号保存备注。旧资料先确认归属再绑定。没有记录时，点「读取新数据」。',
          '「已保存的数据」默认优先原生库存，也可按时间选择 OCR 批次。部分观测只覆盖已识别的装备。'),
        step('.inventory-summary[data-inventory-filter="drive"]', '从数量进入装备明细',
          '点驱动块、卡带、已装备或角色的数量，搜索名称或属性，展开条目核对。OCR 有误时可保存修正或回到扫描诊断重试。',
          '展开「其他同步数据」查看物品、队伍和环境。要留一份当前记录，点「导出账号数据」。'),
        step('.inventory-source-controls', '分清删除记录和删除账号',
          '「删除选中数据」会移除所选来源的保存文件。同一账号再次用 DLL 读取时，成功读取的类别会更新原生快照。',
          '「删除 UID 及数据」还会删除该账号的截图、方案和 Ultra 优先级，无法撤销。')
      ]
    },
    {
      route: 'inventory-management', name: '背包管理', description: '批量筛选、锁定与弃置',
      steps: [
        step('.bm-bulk-actions', '批量找出合适的装备',
          '先选账号、读取记录和空幕或驱动块。输入关键词，或按品质、状态、主副属性和命中数筛选。同组满足任一项，不同组要同时满足。',
          '单击选一件，按住 Ctrl 多选，Ctrl+A 全选筛选结果。「选择符合项」会替换当前选择。'),
        step('.bm-toolbar-actions', '锁定要留的，标记要清理的',
          '原生库存且已启用风险模式时，可修改游戏内锁定和弃置标记。两者可能互相解除，确认前核对所选件数。可停止后续操作。',
          '弃置只做标记。回游戏筛选「已弃置」，连同旧标记一起检查后，再决定是否手动分解。')
      ]
    },
    {
      route: 'role-build', name: '角色配装', description: '用已存记录试算、保存和装配',
      steps: [
        step('.rb-data-selectors', '用自己的装备试算',
          '标准版支持 OCR 批次和 DLL 离线快照。选账号和读取时间，尽量用完整记录。除塔吉多外，图鉴里的角色即使尚未持有也能试算。',
          'UID 可选。列表为空时先去「读取数据」。每个读取时间的方案独立保存。'),
        step('.rb-actions', '算好搭配，记得保存',
          '勾选排除其他角色的装备，再点「计算毕业配装」。归属未知的装备仍会参与。可中途停止，算完核对盘面和词条，点「保存该角色方案」。',
          '空幕和驱动盘面各 100 分，详见「评分规则与等级」。计算和保存都不会改动游戏。'),
        step('[data-role-build-tab="game"]', '将保存的方案装到游戏里',
          '在「游戏配装」选已保存方案，必要时补填游戏内角色名。点「自动装配已保存方案」核对预览。确认后 3 秒内切回游戏角色详情页，保持前台。',
          '相同属性可能识别错。「停止后续输入」不会撤回已完成的操作。删除方案也无法撤销。')
      ]
    },
    {
      route: 'role-build-plus', name: '角色配装 PLUS', description: '原生快照、装备保护和装卸',
      steps: [
        step('.rb-toolbar', '按实际持有的角色配装',
          'PLUS 使用已绑定 UID 的 DLL 快照。核对右上角 UID，搜索角色后计算并保存。「刷新本机快照」只重载已保存的数据。',
          '「读取游戏数据」会直接发起原生读取，需要先在「读取数据」中启用风险模式。'),
        step('[data-role-lock]', '给主力角色的装备加保护',
          '点这把锁，其他角色计算时就不会借走这名角色当前的空幕和驱动。再点可解除，也能用右上角「解锁全部」清除当前 UID 的保护。',
          '这里的锁只影响配装计算。游戏里单件装备的锁定由「背包管理」控制。'),
        step('[data-role-build-tab="game"]', '原生装配与拆卸',
          '在「游戏配装」选已保存方案，可自动装配或拆卸该角色的空幕与驱动。核对 UID、装备转移清单和风险模式，再决定是否执行。',
          '这些操作会改变游戏装备。批量指令发出后无法中断，结果不明时请重新查询状态。')
      ]
    },
    {
      route: 'role-build-ultra', name: '角色配装 Ultra', description: '自定义主副属性的评分优先级',
      steps: [
        step('.rb-priority-row', '按自己的偏好打分',
          '选择已读取的角色，在「优先级自定义」里给主属性、副属性各选至少一项。P5 最高，「—」表示未启用。',
          '例如最看重的属性设为 P5，次选设为 P3。仍需满足图鉴推荐套装和角色终端规则。'),
        step('.rb-priority-controls', '先保存优先级，再重新计算',
          '点「保存优先级」，再去计算配装。清空后也要保存才生效，保存前可撤销。优先级按 UID 和角色保留，仅 Ultra 使用。',
          'Ultra 与 PLUS 共用保护锁和方案。「保存该角色方案」会替换旧方案，保存优先级不会。')
      ]
    },
    {
      route: 'tools', name: '更新与帮助', description: '快捷键、更新记录和诊断日志',
      steps: [
        step('.desktop-utilities', '查看更新，排查问题',
          '点「更新内容」切换版本查看变化。遇到功能报错或闪退，打开「诊断日志」，刷新记录或导出诊断包。',
          'Ctrl + 1 至 5 对应配队、角色和三类图鉴，6、7 打开标准版和 PLUS，8、9 打开背包数据和读取数据。'),
        step('#userGuideButton', '忘了哪一步，随时回来查',
          '侧栏最下方的「使用说明」可以按功能回看，也可以从头演示。试试先选自己的角色组一队，想优化装备时再导入背包。',
          '演示中的选择不会被保存，也不会替你确认 DLL 读取风险。')
      ]
    }
  ];

  const allSteps = chapters.flatMap(chapter => chapter.steps.map(item => ({ ...item, chapter })));

  function create(confirm, decorate) {
    const entry = document.querySelector('#userGuideButton');
    const dialog = document.createElement('dialog');
    dialog.id = 'userGuideDialog';
    dialog.setAttribute('aria-label', '可可助手使用说明');
    dialog.innerHTML = `
      <section class="guide-index" hidden>
        <header><img src="mint-avatar.png" alt=""><div><h2>使用说明</h2><p>选择想了解的功能，跟着高亮区域一步步操作。</p></div>
          <button type="button" class="guide-close" aria-label="关闭使用说明">×</button>
        </header>
        <div class="guide-chapters"></div>
        <footer><span>演示不会修改你的数据</span><button type="button" class="guide-primary">从头演示</button></footer>
      </section>
      <div class="guide-loading" role="status" hidden>正在准备示例…</div>
      <button class="guide-spot" type="button" aria-label="点击高亮区域进入下一步" tabindex="-1" hidden>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 3 21 12 13 14 10 22Z"/></svg>
      </button>
      <section class="guide-card" hidden>
        <header><span class="guide-label"></span><span class="guide-count"></span>
          <button type="button" class="guide-close" aria-label="关闭演示">×</button>
        </header>
        <progress aria-label="阅读进度"></progress>
        <div class="guide-copy" aria-live="polite" aria-atomic="true">
          <h2></h2><p></p><p class="guide-hint"></p>
        </div>
        <p class="guide-error" role="alert" hidden></p>
        <footer>
          <button type="button" class="guide-menu">目录</button>
          <button type="button" class="guide-back">上一步</button>
          <button type="button" class="guide-primary"></button>
        </footer>
      </section>`;
    document.body.append(dialog);
    const find = selector => dialog.querySelector(selector);
    const index = find('.guide-index'), card = find('.guide-card'), spot = find('.guide-spot');
    const next = find('.guide-card .guide-primary'), back = find('.guide-back');
    const error = find('.guide-error'), progress = find('progress'), loading = find('.guide-loading');
    const bookmark = 'keke-guide-progress';
    let required = document.documentElement.dataset.guideRequired === 'true';
    let frame, steps, current, target, saving = false;

    for (const chapter of chapters) {
      const button = document.createElement('button');
      button.type = 'button';
      const icon = document.querySelector('[data-user-route="' + chapter.route + '"] svg') || entry.firstElementChild;
      button.append(icon.cloneNode(true));
      button.insertAdjacentHTML('beforeend', '<span><b>' + chapter.name + '</b><small>' + chapter.description + '</small></span>');
      button.onclick = () => start(allSteps.filter(item => item.chapter === chapter));
      find('.guide-chapters').append(button);
    }

    function menu() {
      if (required) return;
      card.hidden = spot.hidden = loading.hidden = true;
      target = null;
      if (frame) frame.hidden = true;
      index.hidden = false;
      if (!dialog.open) dialog.showModal();
      find('.guide-chapters button').focus();
    }

    function start(sequence) {
      steps = sequence;
      current = 0;
      // The bookmark only restores consecutive steps. Only the desktop service
      // decides whether the guide is mandatory and can accept completion.
      if (required) {
        try {
          const read = JSON.parse(localStorage.getItem(bookmark));
          while (current < steps.length - 1 && read?.[current] === steps[current].title) current++;
        } catch { /* Without a usable bookmark start from the beginning. */ }
      }
      index.hidden = true;
      if (!dialog.open) dialog.showModal();
      if (frame) {
        frame.hidden = false;
        showStep();
        return;
      }
      loading.hidden = false;
      frame = document.createElement('iframe');
      frame.inert = true;
      frame.title = '操作示例';
      frame.onload = event => {
        if (!dialog.open || event.currentTarget !== frame) return;
        if (frame.contentWindow.showGuideExample) decorate(frame.contentDocument);
        loading.hidden = true;
        showStep();
      };
      frame.src = 'guide-preview.html';
      dialog.prepend(frame);
    }

    function showStep() {
      const item = steps[current], {route, name} = item.chapter;
      const last = current === steps.length - 1;
      const view = frame.contentWindow;
      target = null;
      if (view.showGuideExample) {
        try {
          view.showGuideExample(route, item.example);
          const panel = view.document.querySelector('[data-user-route-panel]:not([hidden])');
          target = panel?.querySelector(item.target) || view.document.querySelector(item.target);
        } catch (err) {
          console.warn('使用说明示例不可用', err);
        }
      }
      // A configuration update may remove a particular example. Keep its
      // instructions accessible, pointing to the corresponding navigation item.
      const doc = view.showGuideExample ? view.document : document;
      frame.style.visibility = doc === document ? 'hidden' : '';
      if (!target?.getClientRects().length) {
        target = doc.querySelector('[data-user-route="' + route + '"]') || doc.querySelector('#userGuideButton');
      }
      card.hidden = false;
      error.hidden = true;
      find('.guide-label').textContent = name;
      find('.guide-count').textContent = (current + 1) + ' / ' + steps.length;
      progress.max = steps.length;
      progress.value = current + 1;
      find('.guide-copy h2').textContent = item.title;
      find('.guide-copy p').textContent = item.text;
      find('.guide-hint').textContent = item.hint;
      find('.guide-card .guide-close').hidden = find('.guide-menu').hidden = required;
      back.disabled = current === 0;
      next.textContent = !last ? '下一步' : required ? '已阅读完毕' : '结束演示';
      spot.disabled = last;
      spot.hidden = false;
      card.scrollTop = 0;
      position();
      next.focus({preventScroll: true});
      if (required) {
        try { localStorage.setItem(bookmark, JSON.stringify(steps.slice(0, current).map(item => item.title))); }
        catch { /* Completion is persisted separately from browser storage. */ }
      }
    }

    // Keep the control in view, including inside scrollable lists. Anchor the
    // card on a free side and move its pointer when close to a window edge.
    function position() {
      if (!target || card.hidden || !dialog.open) return;
      const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
      const w = dialog.clientWidth, h = dialog.clientHeight;
      const cw = card.offsetWidth, ch = card.offsetHeight, gap = 22, edge = 14;
      const main = target.closest('.main-content');
      target.scrollIntoView({block:'nearest', inline:'nearest', behavior:'instant'});
      let r = target.getBoundingClientRect();
      const sideSpace = cw + gap + edge;
      if (main && (r.top < 76 || r.bottom > h - edge ||
          (Math.max(r.left, w - r.right) < sideSpace && Math.max(r.top, h - r.bottom) < ch + gap + edge))) {
        main.scrollTop += r.top - 92;
        r = target.getBoundingClientRect();
        if (h - r.bottom < ch + gap + edge && r.top < ch + gap + edge && r.height + ch + gap + 2*edge < h) {
          main.scrollTop -= h - r.bottom - edge;
          r = target.getBoundingClientRect();
        }
      }
      const left = Math.max(5, r.left - 5), right = Math.min(w - 5, r.right + 5);
      const top = Math.max(main ? 63 : 5, r.top - 5), bottom = Math.min(h - 5, r.bottom + 5);
      const midX = (left + right) / 2, midY = (top + bottom) / 2;
      Object.assign(spot.style, {left: left + 'px', top: top + 'px', width: right-left + 'px', height: bottom-top + 'px'});
      let x = clamp(midX - cw/2, edge, w - cw - edge);
      let y = clamp(midY - ch/2, edge, h - ch - edge);
      if (w - right >= sideSpace || left >= sideSpace) {
        const after = w - right >= sideSpace;
        x = after ? right + gap : left - gap - cw;
        card.dataset.arrow = after ? 'left' : 'right';
        card.style.setProperty('--pointer', clamp(midY - y, 24, ch - 24) + 'px');
      } else {
        const below = h - bottom >= top;
        y = clamp(below ? bottom + gap : top - gap - ch, edge, h - ch - edge);
        card.dataset.arrow = below ? 'top' : 'bottom';
        card.style.setProperty('--pointer', clamp(midX - x, 24, cw - 24) + 'px');
      }
      card.style.left = x + 'px';
      card.style.top = y + 'px';
    }

    async function advance() {
      if (saving) return;
      if (current < steps.length - 1) {
        current++;
        showStep();
        return;
      }
      if (!required) return dialog.close();
      saving = next.disabled = back.disabled = true;
      error.hidden = true;
      next.textContent = '正在保存…';
      try {
        await confirm();
        try { localStorage.removeItem(bookmark); } catch { /* Optional bookmark. */ }
        delete document.documentElement.dataset.guideRequired;
        required = false;
        dialog.close();
      } catch (err) {
        error.textContent = err.message || '未能保存阅读记录，请重试。';
        error.hidden = false;
        next.textContent = '已阅读完毕';
        position();
      } finally {
        saving = next.disabled = back.disabled = false;
      }
    }

    entry.onclick = menu;
    find('.guide-index .guide-primary').onclick = () => start(allSteps);
    find('.guide-menu').onclick = menu;
    dialog.querySelectorAll('.guide-close').forEach(button => {
      button.onclick = () => { if (!required) dialog.close(); };
    });
    back.onclick = () => { if (current > 0) { current--; showStep(); } };
    next.onclick = spot.onclick = advance;
    dialog.addEventListener('cancel', event => { if (required) event.preventDefault(); });
    dialog.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.repeat && ['Enter', ' '].includes(event.key)) event.preventDefault();
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      frame?.remove();
      frame = target = null;
      card.hidden = spot.hidden = loading.hidden = index.hidden = true;
    });
    window.addEventListener('resize', position);
    if (required) start(allSteps);
    return {
      whenClosed: () => dialog.open ? new Promise(resolve => dialog.addEventListener('close', resolve, {once:true})) : Promise.resolve()
    };
  }
  return {create};
})();
