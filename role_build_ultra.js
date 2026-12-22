/* Ultra owns only affix priorities. The guide still supplies the cassette set and terminal. */
window.KekeUltraPriorities = (() => {
  const { AFFIX_OPTIONS, PRIORITY_WEIGHTS } = window.KekeCassetteScoring;
  const groups = [
    { kind: 'main', label: '主属性', scope: '空幕 60 分' },
    { kind: 'sub', label: '副属性', scope: '空幕 40 分 · 驱动 100 分' }
  ];

  function affixes(settings, kind) {
    return AFFIX_OPTIONS[kind].flatMap(name => {
      const priority = settings?.[kind]?.[name];
      return Number.isInteger(priority) && priority >= 1 && priority <= 5 ? [{ name, priority }] : [];
    });
  }

  function cassette(guide, settings) {
    return {
      ...guide,
      recommended_main_affixes: affixes(settings, 'main'),
      recommended_sub_affixes: affixes(settings, 'sub')
    };
  }

  function readDraft(editor, saved) {
    const settings = { main: {}, sub: {} };
    for (const input of editor?.querySelectorAll('input:checked') || []) {
      if (input.value !== '0') settings[input.dataset.kind][input.dataset.affix] = Number(input.value);
    }
    const unchanged = groups.every(({kind}) => {
      const rows = saved['recommended_' + kind + '_affixes'];
      return rows.length === Object.keys(settings[kind]).length && rows.every(row => settings[kind][row.name] === row.priority);
    });
    return unchanged ? null : settings;
  }

  function groupView(cassette, { kind, label, scope }) {
    const priorities = new Map(cassette['recommended_' + kind + '_affixes'].map(row => [row.name, row.priority]));
    const base = kind === 'sub' ? '只计基础分' : '按 P0（25%）计分';
    const rows = AFFIX_OPTIONS[kind].map((name, index) => {
      const selected = priorities.get(name) || 0;
      const choices = Object.entries(PRIORITY_WEIGHTS).map(([level, weight]) => {
        const title = level === '0' ? `未启用 · ${base}` : kind === 'sub'
          ? `P${level} · 命中时优先级按 ${level} 计算` : `P${level} · 权重 ${Math.round(weight * 100)}%`;
        return `<label title="${title}"><input type="radio" name="ultra-${kind}-${index}" data-kind="${kind}" data-affix="${name}" value="${level}" aria-label="${label} ${name} ${title}" ${selected === Number(level) ? 'checked' : ''}><span>${level === '0' ? '—' : 'P' + level}</span></label>`;
      }).join('');
      return `<div class="rb-priority-row" role="radiogroup" aria-label="${label} ${name}"><span>${name}</span><div class="rb-priority-scale">${choices}</div></div>`;
    }).join('');
    return `<section class="rb-priority-group"><header><h3>${label} <span>已选 ${priorities.size}</span></h3><small>${scope}</small>
      <p class="rb-priority-base" data-priority-base="${kind}">未启用<b>${base}</b></p></header>${rows}</section>`;
  }

  function editor(role, notice, config, busy) {
    const dirty = !!role.draft;
    const values = dirty ? cassette(null, role.draft) : role.cassette;
    const main = values.recommended_main_affixes.length;
    const sub = values.recommended_sub_affixes.length;
    const hint = dirty ? (main || sub ? '修改尚未保存，点击「保存优先级」后生效。' : '保存后将清空该角色的优先级。') :
      main && sub ? '评分使用该角色已保存的优先级。' : '请为主、副属性各选至少一项，保存后即可评分。';
    return `<section class="rb-priorities" aria-label="优先级自定义">
      <div class="rb-priority-bar">
        <div class="rb-priority-controls">
          <div><h3>优先级自定义 · ${escapeHtml(role.name)}</h3><p>「—」表示未启用，P5 最高。设置仅在 Ultra 中生效。</p></div>
          <div><button type="button" class="rb-button" data-clear-priorities ${busy || !(main || sub) ? 'disabled' : ''}>清空</button>
          ${dirty ? `<button type="button" class="rb-button" data-undo-priorities ${busy ? 'disabled' : ''}>撤销修改</button>` :
            `<button type="button" class="rb-button" data-priority-calculate ${main && sub ? '' : 'disabled'}>去计算配装</button>`}
          <button type="button" class="rb-button rb-button-primary" data-save-priorities ${!dirty || busy ? 'disabled' : ''}>保存优先级</button></div>
        </div>
        <p class="rb-priority-status${dirty || config?.error ? ' is-pending' : ''}" role="status">${escapeHtml(notice || config?.error || hint)}</p>
        <p class="rb-priority-rule">每条有效副属性都有基础分。命中已启用的属性可获得奖励，奖励取决于命中条数和优先级。</p>
      </div>
      <fieldset class="rb-priority-groups" ${busy ? 'disabled' : ''}>${groups.map(group => groupView(values, group)).join('')}</fieldset>
      ${config?.file ? `<p class="rb-priority-file">配置保存位置　${escapeHtml(config.file)}</p>` : ''}
    </section>`;
  }

  function summary(role) {
    const rows = groups.map(({ kind, label }) => {
      const selected = [...role.cassette['recommended_' + kind + '_affixes']].sort((a, b) => b.priority - a.priority);
      const list = selected.map(row => `<span>${row.name} <b>P${row.priority}</b></span>`).join('');
      return `<div><strong>${label}</strong>${list || '<span>未设置</span>'}</div>`;
    }).join('');
    return `<div class="rb-priority-summary"><div>${rows}${role.draft ? '<span class="rb-action-notice">有未保存的修改，当前显示已保存的优先级。</span>' : ''}</div><button type="button" class="rb-button" data-edit-priorities>调整优先级</button></div>`;
  }

  return { cassette, readDraft, editor, summary };
})();
