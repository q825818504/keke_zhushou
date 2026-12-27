/* Shared air-curtain recommendation scoring used by maintenance previews and the user build page. */
window.KekeCassetteScoring = (() => {
  // These percentages apply to the main stat. Substats use the P1–P5 ranks directly.
  const PRIORITY_WEIGHTS = Object.freeze({ 0: 0.25, 1: 0.4, 2: 0.55, 3: 0.7, 4: 0.85, 5: 1 });
  const MAIN_POINTS = 60;
  const SUB_POINTS = 40;
  const SUB_SLOT_COUNT = 4;
  const SUB_BASE_SHARE = 0.25;
  const SUB_RULE = '副属性得分由基础分和命中奖励组成。金色驱动每条有效副属性得 6.25 分，命中已启用的属性每条最多再得 18.75 分。金色空幕对应为 2.5 分和 7.5 分。只看前四个槽位，重复、缺失或无效的词条不加分。';
  const BONUS_RULE = 'P1 至 P5 分别按 1 至 5 计算。命中几条，就用命中的优先级之和，除以该装备可用的同等数量最高优先级之和，再乘以这几条的奖励上限。未命中只得基础分。';
  // B/A/S gear values are 0.6/0.8/1.0 of the gold (S) baseline across
  // cartridge main/sub stats and module sub stats. Module shape scales the
  // absolute value, but does not change the ratio between rarities.
  const QUALITY_MULTIPLIERS = Object.freeze({ gold: 1, purple: 0.8, blue: 0.6 });
  const ELEMENT_NAMES = ["光", "暗", "灵", "咒", "魂", "相"];
  // The guide and Ultra offer the same choices, including flat and percentage variants.
  const AFFIX_OPTIONS = {
    main: [
      "生命值百分比", "攻击力百分比", "防御力百分比", "暴击率", "暴击伤害",
      "环合强度", "倾陷强度", "治疗加成", "光属性异能伤害增强", "灵属性异能伤害增强",
      "咒属性异能伤害增强", "暗属性异能伤害增强", "魂属性异能伤害增强", "相属性异能伤害增强",
      "心灵伤害增强"
    ],
    sub: [
      "生命值百分比", "攻击力百分比", "防御力百分比", "生命值", "攻击力", "防御力",
      "暴击率", "暴击伤害", "环合强度", "倾陷强度", "通用伤害增强"
    ]
  };

  function rawName(value) {
    if (typeof value === "string") return value;
    return value?.name || value?.names?.zh_cn || value?.names?.zh_CN || value?.id || "";
  }

  function canonicalAffix(value) {
    const raw = String(rawName(value)).trim();
    if (!raw) return "";
    const compact = raw.replace(/[\s\u3000]/g, "");
    const isPercent = typeof value === "object" && (value.is_percent === true || value.percent === true);
    const percentNamed = /百分比|[%％]/.test(compact);
    for (const base of ["攻击力", "生命值", "防御力"]) {
      if (compact.startsWith(base)) {
        if (percentNamed || isPercent) return base + "百分比";
        return base;
      }
    }
    if (compact.includes("暴击率")) return "暴击率";
    if (compact.includes("暴击伤害")) return "暴击伤害";
    if (compact.includes("环合强度")) return "环合强度";
    if (compact.includes("倾陷强度")) return "倾陷强度";
    if (compact.includes("通用伤害增强") || compact.includes("全伤害增强") || compact.includes("全伤害加成")) return "通用伤害增强";
    if (compact.includes("元素伤害加成")) return "元素伤害加成";
    return compact
      .replace(/[（()）]/g, "")
      .replace(/[%％]/g, "");
  }

  function expandPoolAffix(value) {
    const raw = rawName(value).replace(/[\s\u3000]/g, "");
    if (!raw) return [];
    for (const base of ["攻击力", "生命值", "防御力"]) {
      if (raw.startsWith(base) && /固定值/.test(raw) && /[%％]/.test(raw)) {
        return [base + "百分比", base];
      }
      if (raw.startsWith(base) && /固定值/.test(raw)) return [base];
      if (raw.startsWith(base) && /[%％]|百分比/.test(raw)) return [base + "百分比"];
    }
    if (/元素伤害[（(].*[光灵咒暗魂相]/.test(raw)) return ELEMENT_NAMES.map(name => name + "属性异能伤害增强");
    return [canonicalAffix(value)].filter(Boolean);
  }

  function priorityValue(value) {
    const priority = Math.round(Number(value) || 0);
    return priority >= 1 && priority <= 5 ? priority : 0;
  }

  function weightForPriority(priority) {
    return Object.hasOwn(PRIORITY_WEIGHTS, priority) ? PRIORITY_WEIGHTS[priority] : 0;
  }

  function qualityTier(item) {
    const value = String(item?.rarity ?? item?.quality ?? "").trim().toLowerCase();
    if (/^(?:s|5|s-rank|s-class|orange|gold|golden|legendary|金|橙)$/.test(value) || /(?:orange|gold|legendary|金|橙)/.test(value)) return "gold";
    if (/^(?:a|4|a-rank|a-class|purple|pink|epic|紫)$/.test(value) || /(?:purple|pink|epic|紫)/.test(value)) return "purple";
    if (/^(?:b|3|b-rank|b-class|blue|rare|蓝)$/.test(value) || /(?:blue|rare|蓝)/.test(value)) return "blue";
    // Older snapshots may not contain rarity; keep them comparable to the
    // historical score, which is now the gold baseline.
    return "gold";
  }

  function qualityMultiplier(item) {
    return QUALITY_MULTIPLIERS[qualityTier(item)];
  }

  function recommendationMap(cassette, kind) {
    const items = cassette?.["recommended_" + kind + "_affixes"];
    const result = new Map();
    for (const item of Array.isArray(items) ? items : []) {
      const name = canonicalAffix(item);
      const priority = priorityValue(item?.priority);
      if (name && priority) result.set(name, priority);
    }
    return result;
  }

  function poolItems(pool) {
    if (Array.isArray(pool)) return pool;
    if (Array.isArray(pool?.items)) return pool.items;
    return [];
  }

  function legalSubAffixes(cassette, catalogCassette, priorities) {
    const pool = poolItems(catalogCassette?.sub_affix_pool).length
      ? poolItems(catalogCassette.sub_affix_pool)
      : poolItems(cassette?.sub_affix_pool);
    if (pool.length) return new Set(pool.flatMap(expandPoolAffix).filter(Boolean));
    return new Set([...AFFIX_OPTIONS.sub, ...priorities.keys()]);
  }

  function attributePriority(attribute, priorities) {
    const name = canonicalAffix(attribute);
    return { name, priority: priorities.get(name) || 0 };
  }

  // Only the bonus for k hits is compared to the best k legal priorities. Adding
  // a P1 outside the item cannot change that benchmark or any existing base points.
  function bonusTable(priorities, legal) {
    const best = [0];
    const levels = [...priorities].filter(([name]) => legal.has(name)).map(([,level]) => level).sort((a,b) => b-a);
    for (const level of levels) best.push(best[best.length-1] + level);
    return {priorities, legal, best};
  }

  // A batch belongs to one synchronous solve. Never reuse the priority maps
  // across an edit, another snapshot or an Ultra draft.
  function forCassette(cassette) {
    const main = recommendationMap(cassette, "main");
    const sub = recommendationMap(cassette, "sub");
    const tapes = new Map(), drives = new Map();
    return {
      scoreItem(item, catalog) {
        if (!tapes.has(catalog)) tapes.set(catalog, bonusTable(sub, legalSubAffixes(cassette,catalog,sub)));
        return scoreTape(item, cassette, catalog, main, tapes.get(catalog));
      },
      scoreDrive(item, catalog) {
        const stats = item?.sub_stats || item?.sub_attributes;
        if (!sub.size || !Array.isArray(stats) || !stats.length) return null;
        if (!drives.has(catalog)) {
          const pool = Object.values(catalog?.qualities || {}).find(row => row.random_stats?.length)?.random_stats;
          drives.set(catalog, pool?.length ? bonusTable(sub, new Set(pool.map(canonicalAffix))) : null);
        }
        const table = drives.get(catalog);
        if (!table) return null;
        const tier = qualityTier(item), multiplier = QUALITY_MULTIPLIERS[tier];
        const subs = scoreSubStats(stats, table, 100, multiplier);
        if (!subs) return null;
        const baseScore = subs.rawPoints;
        return {quality:tier, qualityMultiplier:multiplier, baseScore, score:baseScore * multiplier,
          attributes:subs.attributes, subBreakdown:subs.breakdown};
      }
    };
  }

  function scoreSubStats(stats, {priorities, legal, best}, maxPoints, multiplier) {
    if (best.length === 1) return null;
    const seen = new Set();
    let hitCount = 0, prioritySum = 0;
    const attributes = (Array.isArray(stats) ? stats : []).slice(0, SUB_SLOT_COUNT).map(stat => {
      const row = attributePriority(stat, priorities);
      const valid = !!row.name && legal.has(row.name) && !seen.has(row.name);
      if (valid) {
        seen.add(row.name);
        if (row.priority > 0) {
          hitCount++;
          prioritySum += row.priority;
        }
      }
      return { ...row, valid };
    });
    const bestSum = best[hitCount];
    const perSlot = maxPoints / SUB_SLOT_COUNT;
    const base = perSlot * SUB_BASE_SHARE * seen.size;
    const bonus = hitCount ? perSlot * (1 - SUB_BASE_SHARE) * hitCount * prioritySum / bestSum : 0;
    return {
      attributes, rawPoints: base + bonus,
      breakdown: { validCount: seen.size, hitCount, prioritySum, bestSum,
        basePoints: base * multiplier, bonusPoints: bonus * multiplier }
    };
  }

  function scoreTape(item, cassette, catalogCassette, mainPriorities, table) {
    const mainAttribute = (item?.main_stats || item?.main_attributes || [])[0] || null;
    const main = attributePriority(mainAttribute, mainPriorities);
    const knownMain = main.priority > 0 || AFFIX_OPTIONS.main.includes(main.name)
      || poolItems(catalogCassette?.main_affix_pool || cassette?.main_affix_pool).some(entry => expandPoolAffix(entry).includes(main.name));
    const mainWeight = mainPriorities.size && knownMain ? weightForPriority(main.priority) : 0;
    const tier = qualityTier(item), multiplier = QUALITY_MULTIPLIERS[tier];
    const subs = scoreSubStats(item?.sub_stats || item?.sub_attributes || [], table, SUB_POINTS, multiplier);
    const baseMainPoints = MAIN_POINTS * mainWeight;
    const baseSubPoints = subs?.rawPoints ?? 0;
    const mainPoints = baseMainPoints * multiplier;
    const subPoints = baseSubPoints * multiplier;
    return {
      item,
      quality: tier,
      qualityMultiplier: multiplier,
      mainName: rawName(mainAttribute),
      mainPriority: main.priority,
      mainWeight,
      mainPoints,
      mainEligible: main.priority > 0,
      subAttributes: subs?.attributes || [],
      subBreakdown: subs?.breakdown ?? null,
      baseMainPoints,
      baseSubPoints,
      subPoints,
      score: mainPoints + subPoints
    };
  }

  function byScore(a, b) {
    return b.score - a.score || b.mainPoints - a.mainPoints || b.subPoints - a.subPoints;
  }

  function scoreItem(item, cassette, catalog) {
    return forCassette(cassette).scoreItem(item, catalog);
  }

  function scoreDrive(item, cassette, catalog) {
    return forCassette(cassette).scoreDrive(item, catalog);
  }

  function grade(value) {
    if (!Number.isFinite(value)) return null;
    return value >= 95 ? "ACE" : value >= 85 ? "S" : value >= 70 ? "A" : value >= 50 ? "B" : "C";
  }

  function scoreLoadout(tapeScore, drives, board) {
    const active = new Set((board || []).map(([r,c]) => `${r}:${c}`)), used = new Set();
    if (!active.size || !Number.isFinite(tapeScore)) return null;
    let driveScore = 0;
    for (const { item, score } of drives) {
      if (!Number.isFinite(score) || !item.placement || !item.cells?.length) return null;
      for (const [r,c] of item.cells) {
        const key = `${r+item.placement.row}:${c+item.placement.column}`;
        if (!active.has(key) || used.has(key)) return null;
        used.add(key);
      }
      driveScore += score * item.cells.length / active.size;
    }
    const total = tapeScore + driveScore;
    return { tapeScore, driveScore, total, graduation: total / 2, grade: grade(total/2), filled: used.size, capacity: active.size };
  }

  function rank(items, cassette, catalogCassette) {
    const batch = forCassette(cassette);
    const scored = (Array.isArray(items) ? items : [])
      .filter(item => item?.category === "tape")
      .map((item, index) => ({ ...batch.scoreItem(item, catalogCassette), index }));
    const hasRecommendedMain = scored.some(entry => entry.mainEligible);
    const primary = scored.filter(entry => hasRecommendedMain ? entry.mainEligible : true).sort(byScore);
    const fallback = hasRecommendedMain ? scored.filter(entry => !entry.mainEligible).sort(byScore) : [];
    return { candidates: primary, fallback, fallbackMode: !hasRecommendedMain, total: scored.length };
  }

  return {
    AFFIX_OPTIONS,
    PRIORITY_WEIGHTS,
    MAIN_POINTS,
    SUB_POINTS,
    SUB_SLOT_COUNT,
    SUB_RULE,
    BONUS_RULE,
    QUALITY_MULTIPLIERS,
    canonicalAffix,
    weightForPriority,
    qualityTier,
    qualityMultiplier,
    forCassette,
    scoreItem,
    scoreDrive,
    scoreLoadout,
    grade,
    rank
  };
})();
