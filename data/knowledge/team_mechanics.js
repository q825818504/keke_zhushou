// Shared by the guide editor and the public client. This is built-in application code,
// never downloaded with the JSON configuration. Character IDs stay stable across renames.
window.KekeTeamMechanics = (() => {
  "use strict";

  // A route describes the action that actually needs field time. Each alternative can
  // lead an explicitly maintained team, even when the encyclopedia calls it a support.
  // The numbers are fit categories (3 direct engine, 2 compatible, 1 secondary use).
  const routes = {
    zhenhong: { fit: { 盈蓄: 3 }, action: "备好斗志再开升腾之赤，变身后保持驻场", duty: "变身输出", long: true },
    xiaozhi:  { fit: { 盈蓄: 3 }, action: "另攒金谷和变轨次数，开金谷市场后结算", duty: "金谷结算", long: true },
    nanali:   { fit: { 创生: 3, 覆纹: 2 }, action: "先做辅助准备，进入权柄后持续打追加，切人会解除权柄", duty: "创生强化", long: true },
    bohe:     { fit: { 创生: 3, 覆纹: 2 }, action: "用普攻、突进与多段范围终结覆盖目标", duty: "范围短打" },
    jiuyuan:  { fit: { 创生: 3, 覆纹: 2, 盈蓄: 2 }, action: "缔结致命玫约，终结时统一清算", duty: "玫约清算" },
    ling:     { fit: { 盈蓄: 2, 创生: 2, 延滞: 2 }, action: "铭隙鉴刻接终结短爆发，额外一击要看敌方等级", duty: "光位启动" },
    xun:      { fit: { 创生: 3 }, action: "先记录技能，再等时计蓄满且场上有株时开时停，期间不能换人", duty: "时停爆发", long: true },
    yiluoyi:  { fit: { 创生: 2, 盈蓄: 2, 覆纹: 1 }, action: "先积臆想再开梦境，梦境内用白日梦或清明梦输出", duty: "治疗增攻", conditional: true },
    yiermu:   { fit: { 盈蓄: 3, 延滞: 2, 创生: 2 }, action: "前台提升信号后放终结，转后台用追忆协攻", duty: "增攻协攻" },
    kaesi:    { fit: { 延滞: 3, 浸染: 2 }, action: "挂追缉许可，恶名往复期间积满罪状再裁断", duty: "裁断短打", long: true },
    mingyin:  { fit: { 延滞: 3, 浸染: 3, 盈蓄: 2 }, action: "单体挂泛音列或对群铺音域，二选一，满 30 弦能打同调共振", duty: "补施延滞", long: true },
    hasuoer:  { fit: { 延滞: 3, 浸染: 2, 盈蓄: 2 }, action: "先攒闪送之力，紧急派送时集中输出，切人会退出", duty: "相位短打" },
    yi:       { fit: { 延滞: 2, 浸染: 2, 盈蓄: 2 }, action: "先挂兽牙影刺，用潜影追击，切人前结束输出段", duty: "影刺追击" },
    canhong:  { fit: { 浊燃: 3, 失谐: 3, 覆纹: 3 }, action: "完成换人再进幻境，用魇舞追加攻击并扩散持续伤害", duty: "蚀心短打", long: true },
    baizang:  { fit: { 浊燃: 3, 失谐: 3, 覆纹: 2 }, action: "生成言灵字再展开判予秋，留意耗血与领域结束时机", duty: "言灵短打", long: true },
    anhunqu:  { fit: { 失谐: 3, 浊燃: 2, 黯星: 2 }, action: "变轨接第五段普攻挂噩梦，倾陷窗口集中输出", duty: "噩梦短打" },
    dafutier: { fit: { 失谐: 3, 浊燃: 2, 黯星: 2 }, action: "全队援护将同振叠到两层，再用强化技和幻影移行", duty: "援护破韧" },
    lingke:   { fit: { 覆纹: 3, 创生: 2 }, action: "普攻积谐频，领域内按需要手选合击对象与减抗属性", duty: "合击减抗" },
    heiyu:    { fit: { 黯星: 3, 失谐: 3, 浸染: 3 }, action: "积恶意后开终结驻场，失乐鸟需要其他队友在场命中标记", duty: "启动协攻" },
    haiyue:   { fit: { 黯星: 3, 浸染: 2, 失谐: 2 }, action: "开启华彩，普攻和水母弹持续命中，再开终结", duty: "华彩短打" },
    haniya:   { fit: { 黯星: 2 }, action: "以音箱合奏攒主角光环，再用蓄力魔法炮", duty: "音箱增攻", conditional: true },
    fadiya:   { fit: { 黯星: 2, 失谐: 2 }, action: "管理失血阈值，敌神者期间打心灵追击，切人会结束", duty: "承伤分摊", conditional: true },
    exe:      { fit: { 黯星: 3, 失谐: 3, 浊燃: 1 }, action: "连击攒帧，每 10 帧导出一个残像，开终结后重新攒帧打变轨", duty: "残像输出", long: true },
    nixia:    { fit: { 黯星: 3, 失谐: 3, 浸染: 2 }, action: "攒满 100 点逸散思绪后开超共感，显现惧形打满三段", duty: "留层协攻" },
    adeler:   { fit: { 浊燃: 1, 覆纹: 1 }, action: "先积业再开诛恶护持", duty: "护盾持续伤", conditional: true },
    zaowu:    { fit: { 浊燃: 1 }, action: "聚怪后开终结，攻击加成给其他队员", duty: "聚怪增攻", conditional: true },
    edjia:    { fit: { 盈蓄: 1 }, action: "短时引导狂流，持续使用会延长冷却", duty: "领域治疗", conditional: true },
    huili:    { fit: { 浊燃: 1 }, action: "先积喝彩，聚光后按换幕条件交接", duty: "治疗换幕", conditional: true }
  };
  const prerequisites = { 盈蓄: ["创生", "延滞"], 失谐: ["浊燃", "黯星"] };
  const pairElements = { 创生: ["光", "灵"], 延滞: ["光", "相"], 浸染: ["魂", "相"],
    黯星: ["魂", "暗"], 浊燃: ["咒", "暗"], 覆纹: ["灵", "咒"] };
  const isPlayable = id => typeof id === "string" && id !== "tajiduo";

  // A guide describes one rotation. Its existence alone does not establish a
  // sustained damage role. Re-evaluate the same policy for old cached guides.
  const mainRoutes = new Set([
    "zhenhong","xiaozhi","nanali","bohe","kaesi","mingyin","canhong",
    "baizang","anhunqu","heiyu","haiyue","exe","nixia"
  ]);
  // This is a default for unpinned slots only. A maintained, valid rotation
  // can always be chosen explicitly, regardless of the encyclopedia role.
  function leadMode(id, kind, members = []) {
    if (!isPlayable(id)) return "support";
    // These are secondary rotations on a team with a competing field carry.
    if (id === "bohe" && members.some(t => ["nanali","canhong","baizang"].includes(t))) return "manual";
    if (id === "haiyue" && members.some(t => ["anhunqu","nixia"].includes(t))) return "manual";
    if (mainRoutes.has(id)) return "auto";
    // A future character needs both an explicit damage role and a maintained guide.
    return !Object.hasOwn(routes,id) && kind === "main" ? "auto" : "manual";
  }

  // Read the effective skills/parameters after application of maintainer overrides.
  // City skills, unselected awakenings, and weapon suggestions grant no combat effect.
  function actor(name, data, kind, investment) {
    const id = data.id;
    const knowledge = data.knowledge || {};
    const choices = window.KekeTeamRotation.choices(data,investment);
    const skills = (knowledge.skills || []).filter(s => s.category !== "City");
    const skill = key => key && skills.find(s => s.name === key);
    const has = (key, pattern) => {
      const s = skill(key);
      return Boolean(s && (!pattern || pattern.test(s.raw_text || s.description || "")));
    };
    let quick = "";
    for (const skill of skills) {
      const full = (skill.parameters || []).find(p =>
        /环合值/.test(p.label || p.name || "") && Number(p.values?.[0] ?? p.current_value) >= 100);
      if (!full) continue;
      quick = /「([^」]+)」环合值/.exec(full.label || full.name || "")?.[1] || skill.name;
      break;
    }
    const route = routes[id];
    const heal = id === "yiluoyi" && has("未来自我连续性假设", /治疗/)
      || id === "edjia" && has("狂流", /治疗/) || id === "huili" && has("幕间曲", /回复生命/);
    const shield = id === "adeler" && has("诛恶护持", /护盾/);
    const share = id === "fadiya" && has("话语中断的否定", /分摊/);
    const buffs = {
      yiluoyi: ["未来自我连续性假设","点按变轨","攻击力增益持续时间"],
      zaowu: ["千钧隆重的饕餮宴","开终结","持续时间"],
      heiyu: ["恳请众魂安息","开终结","攻击提升持续时间"],
      haniya: ["静默月林的守护者","放音箱","持续时间"],
      yiermu: ["一如昨日光景","开终结","增益持续时间"]
    };
    const [buffSkill, trigger, durationLabel] = buffs[id] || [];
    const buff = has(buffSkill, /攻击力|攻击增益|攻击提升/);
    // Only quote skill durations that are constant across all documented levels.
    // 黑羽's transformation and the team attack buff have different timers.
    const duration = skill(buffSkill)?.parameters?.find(p => (p.label || p.name) === durationLabel)?.values;
    const fixed = Array.isArray(duration) && /^\d+(?:\.\d+)?秒$/.test(duration[0]) && duration.every(v => v === duration[0]);
    const buffDuration = id === "heiyu" && choices.awake("坏骨头") ? "25秒"
      : id === "haniya" && choices.awake("传说！后排靠窗的故乡") && fixed ? (parseFloat(duration[0])+4)+"秒"
      : fixed ? duration[0] : "";
    const buffNote = buff ? name + trigger + (buffDuration ? "（" + buffDuration + "）" : "") : "";
    const shred = id === "lingke" && has("精确调频", /抗性/);
    const mark = id === "heiyu" && has("葬羽冥", /失乐鸟/);
    const offField = mark || id === "haniya" && has("静默月林的守护者", /合奏/)
      || id === "yiermu" && has("一如昨日光景", /追忆/) || id === "lingke" && has("恶灵CQC", /小贞/);
    const tiers = (knowledge.resonance || []).filter(r => Number(r.level) > 0 && Number(r.level) <= investment.resonance);
    return { id, name, element: data.element, kind, route, has, heal, shield, share, buff, buffNote, shred, mark, offField,
      quick, investment, tiers, ...choices, resonanceLevels:(knowledge.resonance || []).map(r=>Number(r.level)),
      firstCharge: id === "canhong" && has("殷红幻景", /环合值.*100/),
      canRelay: id === "nixia" && has("诱发恐惧", /心灵的破绽/),
      appliesStar: id === "nixia" && has("双将", /暗.+黯星/),
      sustain: heal || shield || share || (!route && kind === "sustain"),
      support: buff || shred || (!route && kind === "support"),
      secondary: offField || (!route ? kind === "secondary" : !["adeler","fadiya","huili","edjia","zaowu","yiluoyi"].includes(id))
    };
  }

  function create(characters, cycles, getKind, getInvestment) {
    const cast = new Map();
    for (const [name, data] of Object.entries(characters)) {
      if (isPlayable(data.id)) cast.set(data.id, actor(name, data, getKind(data),
        window.KekeTeamRotation.normalize(data,getInvestment(name))));
    }
    const definitions = cycles.map(c => ({
      id: c.id, name: c.name, attrs: c.attributes.map(a => a.name),
      enhanced: new Set((c.enhancements || []).filter(e => e.description?.trim()).map(e => e.character_id))
    }));
    function analyze(team) {
      const ids = team.member_character_ids;
      const core = cast.get(team.source_core_character_id);
      if (!Array.isArray(ids) || ids.length !== 4 || new Set(ids).size !== 4 || !core || !ids.includes(core.id)
        || ids.some(id => !cast.has(id))) return { valid: false, error: "需要四名不同的可用角色，且主C在队内。" };
      const party = ids.map(id => cast.get(id));
      const {required,missing,error} = window.KekeTeamRotation.requirements(team.editorial?.awakening_requirements,party);
      if (error) return {valid:false,error};
      const companions = party.filter(c => c !== core);
      const attrs = [...new Set(party.map(c => c.element))];
      const possible = definitions.filter(r => r.attrs.every(a => attrs.includes(a)));
      const available = name => possible.some(r => r.name === name);
      const tags = Array.isArray(team.editorial?.tags) ? team.editorial.tags : [];
      const title = String(team.source_archetype || "");
      const specified = team.editorial?.reaction_id;
      const named = definitions.find(r => title.trim().endsWith(r.name + "队"));
      const declared = specified ? definitions.find(r => r.id === specified)
        : named || definitions.find(r => tags.includes(r.name));
      if (specified && !declared) return { valid: false, error: "指定的主环合已不存在，请重新选择。" };
      if (declared && !available(declared.name)) {
        const missing = declared.attrs.filter(a => !attrs.includes(a));
        return { valid: false, error: declared.name + "缺少" + missing.join("、") + "属性入口。" };
      }
      if (specified && named && named.id !== specified)
        return {valid:false, error:"队名写的是" + named.name + "，与选定的" + declared.name + "不同，请统一后再启用。"};
      const fit = core.route?.fit || {};
      const primary = declared?.name || possible.slice().sort((a,b) => (fit[b.name] || 0) - (fit[a.name] || 0))
        .find(r => fit[r.name] || r.attrs.includes(core.element))?.name || "";
      // Historical untitled imports have no declared reaction. A named guide for
      // a known core must have a matching route or explicitly select one.
      if (!primary && core.route && title.trim()) return { valid:false, error:"这四人没有找到与主C配合的环合入口。" };
      const needs = prerequisites[primary] || (primary ? [primary] : []);
      if (needs.some(r => !available(r))) return { valid: false, error: primary + "需要同时建立" + needs.join("与") + "。" };
      // The first gauge belongs to a specific actor. Derived routes start from
      // 灵 or 咒 so that the next state can be applied before the first one ends.
      const openingElements = primary === "盈蓄" ? ["灵"] : primary === "失谐" ? ["咒"] : pairElements[primary] || [];
      const openerIds = party.filter(c => openingElements.includes(c.element)).map(c => c.id);
      if (team.editorial?.opener_id && !openerIds.includes(team.editorial.opener_id))
        return {valid:false, openerIds, error:"指定的起手角色无法在这支队伍中启动" + (primary || "主环合") + "，请重新选择。"};
      const mechanics = evaluate(core, companions, party, primary, needs, possible, team.editorial || {});
      if (!mechanics.valid) return { ...mechanics, openerIds };
      return { ...mechanics, primary, openerIds, requirements:required, missingRequirements:missing, profile: { attrs, reactions: possible.map(r => r.name),
        adjacentPairs: possible.filter(r => r.attrs.length === 2).map(r => r.name),
        derivedReactions: possible.filter(r => r.attrs.length === 3).map(r => r.name) } };
    }
    // The timers belong to individual effects. Never extrapolate a fixed rotation length.
    function durations(party) {
      const spans = {};
      for (const cycle of cycles) {
        const base = cycle.description?.match(/触发异能环合后的(\d+(?:\.\d+)?)秒内/)?.[1];
        if (!base) continue;
        let active = "";
        for (const node of cycle.enhancements || []) {
          if (!party.some(c=>c.id===node.character_id)) continue;
          const longer = node.description?.match(/(?:时间|持续时间)延长至(\d+(?:\.\d+)?)秒/)?.[1];
          if (longer) active = longer;
        }
        spans[cycle.name] = active ? active + " 秒（强化）" : base + " 秒";
      }
      return spans;
    }
    // Building timelines for all 800+ guides would repeat unnecessary work during a joint solve.
    function timeline(team, analysis = analyze(team)) {
      if (!analysis.valid || analysis.missingRequirements.length) return null;
      const party = team.member_character_ids.map(id=>cast.get(id));
      return window.KekeTeamRotation.plan(cast.get(team.source_core_character_id),party,analysis,durations(party));
    }
    function requirements(team) {
      return window.KekeTeamRotation.requirements(team.editorial?.awakening_requirements,
        team.member_character_ids.map(id=>cast.get(id)).filter(Boolean));
    }
    return { analyze, timeline, requirements };
  }

  // Relative priorities for complete rotations. Use the actual actors, enhancements
  // and gauge sources chosen below. A party name/tag, rarity or extra possible
  // reaction is not a reason to promote it. See docs/team-mechanics.md for sources.
  function assessLineup({core, party, primary, sources, enhanced, relay, dualStar, crowd, fit, combined}) {
    const find = id => party.find(c => c.id === id);
    const mode = leadMode(core.id,core.kind,party.map(c => c.id));
    const result = (priority,reason) => ({priority,reason,leadMode:mode,
      label:mode === "support" ? "仅供参考" : mode === "manual" ? "指定打法"
        : ["备选阵容","核心成型","优先推荐"][priority]});
    const priority = text => result(2,text);
    const complete = text => result(1,text);
    if (mode === "support")
      return result(0,core.name + "更适合承担" + (core.route?.duty || "辅助") + "，该带队记录不进入推荐");
    if (mode === "manual") {
      if (core.id === "dafutier") {
        const twoAssists = sources.has("浊燃") && sources.has("黯星") && core.has("同振",/援护技.+叠层/);
        if (twoAssists && enhanced("dafutier","失谐"))
          return result(1,"两次援护叠满同振，失谐配合破鞘，让达芙蒂尔接手破韧和爆发");
        return result(0,"达芙蒂尔打破韧爆发，同振要靠实际援护叠层，不预设一觉强化");
      }
      if (core.id === "lingke") return result(0,"按指定的合击打法分配前台，需主动选择合击队友");
      if (core.id === "xun") return result(0,"按指定的时停打法分配前台，先记技能再攒满时计");
      return result(0,"已按你的选择让" + core.name + "带队，队友在输出前完成准备");
    }
    if (!fit || crowd) return result(0,crowd ? "有队友需要额外占用前台，需错开输出时间" : "按已有攻略安排输出，主环合对主C的直接收益有限");

    const healer = find("yiluoyi")?.heal && find("yiluoyi").buff;
    const gatherBuff = find("zaowu")?.buff && find("zaowu").has("一口吞食", /吸附/);
    const tune = find("lingke")?.shred;
    const speaker = find("haniya")?.buff && find("haniya").offField;
    const feather = find("heiyu")?.quick && find("heiyu").mark;
    const fastStar = feather && sources.get("黯星") === "heiyu" && enhanced("heiyu","黯星");
    const breakAssist = find("dafutier")?.has("同振", /援护技.+叠层/);
    const nightmare = find("anhunqu")?.has("起床气加载中");
    const copy = healer && enhanced("yiluoyi","创生");
    const refresh = enhanced("mingyin","延滞");
    const lengthen = enhanced("hasuoer","延滞");
    const light = sources.get("延滞");
    const relayLight = light === "yiermu" && find("yiermu")?.quick && find("yiermu").buff
      && enhanced("yiermu","延滞");
    const zeroLight = light === "ling" && find("ling")?.quick;
    const quickBurn = enhanced("canhong","浊燃") && find("canhong")?.firstCharge
      && sources.get("浊燃") === "canhong";

    switch (core.id) {
      case "canhong":
        if (!core.has("绯影闪", /幻境状态解除/) || !core.has("燎原", /魇舞.+追加攻击/)) break;
        if (primary === "失谐" && quickBurn && fastStar) {
          if (breakAssist && enhanced("dafutier","失谐")) {
            if (tune) return priority("两次援护帮达芙蒂尔破韧，灵可手选残虹减咒抗，整段幻境留给残虹");
            if (gatherBuff || healer) return priority("残虹和黑羽分两次启动失谐，达芙蒂尔短打破韧，再由残虹驻场");
            return complete("黑羽衔接黯星，达芙蒂尔叠同振，残虹接幻境输出");
          }
          if (nightmare && (gatherBuff || healer) && enhanced("anhunqu","失谐"))
            return complete("残虹与黑羽能连续启动两种状态，安魂曲的额外结算仍需目标已倾陷");
        }
        if (combined && quickBurn && (gatherBuff || healer))
          return priority("先让浊燃持续叠层，再给魇舞安排覆纹和咒抗削减，幻境内不用切人");
        if (primary === "覆纹" && tune && enhanced("lingke","覆纹")) {
          if (gatherBuff && healer) return priority("早雾聚怪，伊洛伊治疗，灵可强化覆纹内的魇舞，适合清群怪");
          return complete("灵可减咒抗并强化覆纹，魇舞可以连续触发追加");
        }
        if (quickBurn && (breakAssist || nightmare)) return complete("暗位接援护启动浊燃，残虹持续叠层并完成幻境连段");
        if (primary === "覆纹") return result(0,"需要为覆纹单独准备环合值，优先让残虹在状态内打完魇舞");
        break;
      case "zhenhong":
        if (primary !== "盈蓄" || !enhanced("zhenhong","盈蓄") || !core.has("独行",/前台/)) break;
        if (copy && (refresh || lengthen) && relayLight && enhanced("yiermu","盈蓄"))
          return priority("曳尔沐叠光伤，" + (refresh ? "明音凛补施" : "哈索尔延长") + "延滞，让真红驻场触发独行");
        if (copy && (refresh || lengthen) && zeroLight)
          return priority("零快速接延滞，伊洛伊复制创生株，真红可留场持续触发独行");
        if ((copy || enhanced("jiuyuan","创生")) && (zeroLight || relayLight))
          return complete("光位能连续衔接两次环合，把花命中的时间留给真红");
        break;
      case "mingyin":
        if (primary === "延滞" && refresh && (relayLight || zeroLight)) {
          if (feather && enhanced("heiyu","浸染") && healer)
            return priority("先启动延滞，再用黑羽另开浸染，明音凛在增伤期内集中打同调共振");
          if (lengthen && healer) return complete("哈索尔延长首次延滞，给明音凛的反复补施留足时间");
        }
        if (primary === "浸染" && feather && sources.get("浸染") === "heiyu" && enhanced("heiyu","浸染")) {
          if (healer && (gatherBuff || speaker)) return priority("黑羽快速启动并延长浸染，双辅助覆盖明音凛的相伤连段");
          return complete("黑羽启动浸染，明音凛在延长的相伤增益内输出");
        }
        break;
      case "exe":
        if (!fastStar || !enhanced("exe","黯星"))
          return result(0,"这条路线需要先攒环合值，给 Exe 留出靠连击提高评分的时间");
        if (primary === "黯星" && gatherBuff && (healer || tune || speaker))
          return priority("黑羽帮 Exe 快速升至 SS，早雾提供增攻，" + (tune ? "灵可手选 Exe 降暗抗" : healer ? "伊洛伊保证续航" : "哈尼娅用音箱接连击"));
        if (healer || speaker || tune || gatherBuff)
          return complete("黑羽快速触发黯星，Exe 用高评分攒帧并带动失乐鸟");
        break;
      case "nixia":
        if (relay) return result(0,"选择后台破绽时要预留凝实情感，适合队友分段接力");
        if (primary === "黯星" && fastStar && dualStar && core.has("闪将",/援护技/) && (breakAssist || nightmare) && (healer || gatherBuff))
          return priority("黑羽切暗位用援护触发闪将，妮夏接手前台，留三层凝实情感打将军");
        if (dualStar && (primary === "失谐" || primary === "黯星") && (breakAssist || nightmare))
          return complete(core.awake("星坠于初春的雪") ? "首轮已有 100 点思绪，可立即用双将施加黯星，后续重新积攒"
            : "暗位让妮夏能用双将直接施加黯星，仍需提前攒满逸散思绪");
        break;
      case "anhunqu":
        if (primary === "失谐" && quickBurn && core.awake("早起出勤之咏") && core.investment.copiedSkill
          && !fastStar && !dualStar && enhanced("anhunqu","失谐") && core.has("起床气加载中",/恶魔的礼物/))
          return complete("残虹先开浊燃，安魂曲借复制技在 5 秒内切回，接黯星打失谐");
        if (primary !== "失谐" || !fastStar || !enhanced("anhunqu","失谐")) break;
        if (quickBurn && gatherBuff) return priority("残虹开浊燃、黑羽补黯星，安魂曲速切打噩梦，倾陷后再争取一次失谐");
        if (gatherBuff || healer || quickBurn) return complete("黑羽加快黯星启动，给安魂曲留出倾陷时的输出窗口");
        break;
      case "heiyu":
        if (fastStar && (nightmare || breakAssist) && (gatherBuff || healer || speaker))
          return complete("先由暗位触发失乐鸟，再让黑羽开终结打魔女连段");
        if (primary === "浸染" && enhanced("heiyu","浸染") && feather && healer)
          return complete("相位接浸染，让黑羽回场打魔女连段");
        break;
      case "nanali":
        if (primary === "创生" && sources.get("创生") === "ling" && find("ling")?.quick && enhanced("nanali","创生")
          && [copy,enhanced("jiuyuan","创生"),enhanced("xun","创生")].filter(Boolean).length >= 2)
          return complete("零开创生，队友增强创生株的输出，娜娜莉进权柄后不再切人");
        break;
      case "kaesi":
        if (primary === "延滞" && lengthen && zeroLight && enhanced("kaesi","延滞") && !refresh)
          return complete("零快速开延滞，哈索尔延长覆盖，卡厄斯等解除再结算");
        break;
      case "baizang":
        if (enhanced("baizang","浊燃") && sources.get("浊燃") === "baizang" && healer && (fastStar || gatherBuff))
          return complete("白藏以言灵字续浊燃，治疗补偿耗血");
        break;
      case "haiyue":
        if (primary === "黯星" && enhanced("haiyue","黯星") && fastStar)
          return result(0,"黑羽替海月启动黯星，华彩要保持命中，泛音等黯星结束再结算");
        return result(0,"海月需要在华彩期间持续命中，水母弹分散时对单输出会受影响");
      case "bohe":
        return result(0,primary === "创生"
          ? "薄荷扩大创生花的伤害范围，适合清群怪，不能增加花数"
          : "让薄荷在覆纹期间集中打灵伤，尽量用范围技覆盖多个目标");
      case "xiaozhi":
        if (primary === "盈蓄" && enhanced("xiaozhi","盈蓄") && copy && (zeroLight || relayLight) && (refresh || lengthen))
          return complete("盈蓄回能支持开市场，仍要积累金谷并承担结算波动");
        break;
    }
    return result(0,"有完整起手和输出步骤，缺少部分专门配合或需要更多准备");
  }

  // The support level is deliberately separate from the count of available attributes.
  // An untriggered reaction never gives points just because a fourth element was added.
  function evaluate(core, companions, party, primary, needs, possible, editorial) {
    const find = id => party.find(c => c.id === id);
    const has = id => Boolean(find(id));
    const is = id => core.id === id;
    const enhanced = (id, name) => has(id) && possible.some(r => r.name === name && r.enhanced.has(id));
    const uses = rx => needs.includes(rx);
    const names = list => list.map(c => c.name).join("、");
    const assists = [];
    const cautions = [];
    const roles = {};
    const conflict = text => ({ valid:false, error:text });
    if (primary === "延滞" && enhanced("mingyin","延滞") && enhanced("kaesi","延滞") && (is("mingyin") || is("kaesi")))
      return conflict("明音凛会反复施加延滞，卡厄斯需要等延滞解除。建议分队，或改用独立的浸染路线。");
    if (primary === "盈蓄" && is("zhenhong") && enhanced("edjia","盈蓄"))
      return conflict("埃德嘉的一次性供能会取代连续盈蓄，无法维持真红的独行触发。");
    const dark = party.some(c => c.element === "暗");
    const nixia = find("nixia");
    const dualStar = dark && nixia?.appliesStar;
    const mode = editorial.nixia_mode;
    if (is("nixia") && mode && !["front","relay"].includes(mode)) return conflict("妮夏打法无效，请重新选择。");
    if (is("nixia") && mode === "relay" && !nixia.canRelay) return conflict("缺少支持心灵的破绽的变轨技能，无法按后台打法计算。");
    // A single stack of 凝实情感 can be spent on one route only. Avoid interpreting
    // free-text notes or labels as skill flags when an editor rewrites a guide.
    const relay = nixia?.canRelay && (!is("nixia") || mode === "relay"
      || (!mode && (primary === "浸染" || has("lingke") || has("yi") || has("hasuoer"))));
    const healers = party.filter(c => c.heal);
    const shields = party.filter(c => c.shield);
    const shares = party.filter(c => c.share);
    const seedsForDelay = is("kaesi") && primary === "延滞" && has("ling") && enhanced("jiuyuan","创生");
    const healOnFlower = (primary === "盈蓄" || seedsForDelay) && enhanced("ling","盈蓄") && !enhanced("edjia","盈蓄");
    const protections = [healers.length && names(healers) + "治疗", shields.length && names(shields) + "护盾",
      shares.length && names(shares) + "分摊", healOnFlower && "零随盈蓄回复"].filter(Boolean);
    const permanent = healers.length || shields.length;
    const survival = protections.join(" · ") || (party.some(c => c.sustain) ? "生存支援" : "无独立治疗或护盾");

    const rotation = [], chain = [];
    const instantStar = nixia?.awake("星坠于初春的雪");
    const tuner = find("lingke");
    const linkReady = tuner?.awake("向全频段呼唤爱！") && tuner.has("瞬息全频振", /同频合击/);
    const sleep = find("anhunqu");
    const returnReady = sleep?.awake("早起出勤之咏") && sleep.investment.copiedSkill && sleep.has("起床气加载中",/恶魔的礼物/);
    const participants = new Set();
    const sources = new Map();
    const opener = find(editorial.opener_id);
    const reserveFeather = is("nixia") && relay && primary === "黯星" && enhanced("heiyu","浸染");
    let access = 0;
    const candidates = element => party.filter(c => c.element === element);
    // Use a fast gauge source or a prepared gauge, then switch to a compatible receiver.
    // Chained effects still require two separate hits on the same target.
    function path(rx, from, to, preferReceiver, preferredSource) {
      const source = preferredSource || (linkReady && from === "灵" && ["覆纹","创生"].includes(rx) ? tuner : null)
        || candidates(from).sort((a,b) => Number(!!b.quick) - Number(!!a.quick)
        || Number(b.firstCharge) - Number(a.firstCharge)
        || Number(a === core) - Number(b === core)
        || Number(a.canRelay && relay) - Number(b.canRelay && relay))[0];
      const receiver = candidates(to).find(c => c.id === preferReceiver)
        || candidates(to).find(c => c === core) || candidates(to)[0];
      if (!source || source.element !== from || !receiver) return false;
      sources.set(rx,source.id);
      participants.add(source.id);
      participants.add(receiver.id);
      if (linkReady && source === tuner && ["覆纹","创生"].includes(rx)) {
        chain.push({rx,from:source.id,to:receiver.id,method:"link"});
        rotation.push("灵可用瞬息全频振手选" + receiver.name + "，同频合击直接开" + rx);
        access += 2;
        return true;
      }
      const fast = source.quick || source.firstCharge;
      const mayReturn = returnReady && receiver === sleep && ["黯星","浊燃"].includes(rx)
        && !(primary === "失谐" && rx === "浊燃" && !dualStar && !candidates("魂").some(c=>c.quick))
        && !chain.some(e=>e.method === "gift" || e.repeatMethod === "gift");
      if (mayReturn && !fast) {
        chain.push({rx,from:source.id,to:receiver.id,method:"gift"});
        rotation.push("安魂曲先用恶魔的礼物，切" + source.name + "，5 秒内切回安魂曲援护命中开" + rx);
        access += 2;
        return true;
      }
      chain.push({rx,from:source.id,to:receiver.id,method:"assist",
        ...(mayReturn && source.firstCharge ? {repeatMethod:"gift"} : {})});
      const method = source.id === "yiermu" && source.awake("304 今日一如往昔") ? "用入战效果或离去的人们攒满"
        : source.quick ? "用「" + source.quick + "」攒满" : source.firstCharge ? "用入战被动或手动攒满"
        : source.id === "haniya" && source.offField ? "先预攒，放音箱后用普攻补满" : "用普攻或技能攒满";
      const target = receiver.id === "exe" ? " " + receiver.name + " " : receiver.name;
      rotation.push(source.name + method + "环合值，切" + target + "援护命中开" + rx);
      if (mayReturn && source.firstCharge) rotation.push("续轮可先用恶魔的礼物，再经残虹切回安魂曲");
      if (fast) access += source.quick ? 2 : 1;
      return true;
    }
    const edges = pairElements[primary];
    if (primary === "盈蓄") {
      const light = candidates("光").find(c => c.quick) || candidates("光")[0];
      if (!light || !path("创生","灵","光",light.id,opener) || !path("延滞","光","相",null,light)) return conflict("盈蓄缺少创生或延滞的入口。");
      rotation.push("创生花命中同一延滞目标时，让" + core.name + "驻场接能量");
    } else if (primary === "失谐") {
      if (!path("浊燃","咒","暗",null,opener)) return conflict("失谐缺少咒暗浊燃入口。");
      if (dualStar) {
        chain.push({rx:"黯星",from:"nixia",to:"nixia",method:"empathy"});
        rotation.unshift(instantStar ? "妮夏入战已有 100 点逸散思绪，续轮需重新攒满" : "妮夏先攒满 100 点逸散思绪");
        rotation.push("趁浊燃仍在，用双将让超共感命中同一目标施加黯星");
        // A prepared 超共感 saves one assist but costs 100 逸散思绪.
        access += instantStar ? 2 : 1;
      } else if (!path("黯星","魂","暗")) return conflict("失谐缺少暗魂黯星入口。");
      rotation.push("同一目标的两种状态重叠才触发失谐");
    } else if (edges) {
      let [from,to] = edges;
      const reverse = opener ? opener.element === to : core.element === from
        && (is("xun") || reserveFeather || !candidates(from).some(c => c.quick || c.firstCharge));
      if (reverse) [from,to] = [to,from];
      if (!opener && linkReady && to === "灵" && ["覆纹","创生"].includes(primary)) [from,to] = [to,from];
      if (!path(primary,from,to,null,opener)) return conflict("当前成员无法触发" + primary + "。");
    } else rotation.push("按维护说明分配前后台，未指定可验证的主环合");

    // The score is a comparison of execution requirements. It is not a damage estimate.
    // Count each benefit once, even if several actors can provide it.
    const fit = core.route?.fit[primary] || 0;
    let focus = fit * 5 + (core.route?.conditional ? -4 : 0);
    let link = 0;
    let cost = 0;
    const add = (points, reason) => { link += points; assists.push(reason); };
    const caution = (points, reason) => { cost += points; cautions.push(reason); };
    let output = core.route?.action || "让主输出在队友的增益生效后入场";
    if (primary && !fit && core.route) caution(5, "主环合与这名主C的主要输出动作关联较弱");
    if (uses("创生")) {
      const sprouts = enhanced("jiuyuan","创生");
      const copy = enhanced("yiluoyi","创生");
      const petals = enhanced("nanali","创生");
      if (sprouts) add(4,"九原额外生株并提高原株上限，仍需逐次生成");
      if (copy) add(4,"伊洛伊延时复制，复制体不占原株上限且不再复制");
      if (petals) add(4,"娜娜莉提高每株花数并缩短发射间隔");
      if (enhanced("bohe","创生")) add(2,"薄荷扩大花的命中范围，不增加花数");
      if (enhanced("xun","创生")) {
        add(3,"浔时停时创生株继续攻击，先存好时计再开");
        if (!is("xun")) caution(1,"时停不能切人，须与主C的驻场时间错开");
      }
      if (sprouts && (copy || petals)) add(2,"更多原株可配合复制或更密的花雨");
      if (is("nanali")) {
        if (sources.get("创生") === "ling" && find("ling")?.quick) add(2,"零负责快速开花，权柄留给娜娜莉");
        const partners = [sprouts, copy, enhanced("xun","创生")].filter(Boolean).length;
        if (!find("ling")?.quick || partners < 2)
          caution(9,"这是替代创生路线，少了快速光入口或增株、复制、时停中的一环");
      }
    }
    if (uses("延滞")) {
      const long = enhanced("hasuoer","延滞");
      const refresh = enhanced("mingyin","延滞");
      const repeated = enhanced("yi","延滞") || enhanced("yiermu","延滞");
      if (long) add(4,"哈索尔延长延滞，并为攻击延滞目标的队友提供暴击率");
      if (is("kaesi") && enhanced("kaesi","延滞")) {
        focus += long ? 6 : 2;
        if (seedsForDelay) {
          chain.unshift({rx:"创生",from:"jiuyuan",to:"ling",method:"assist"});
          rotation.unshift("九原先攒满环合值，切零援护命中开创生");
          add(6,"九原增株并联动玫约，花命中延滞目标才触发盈蓄");
        }
        output += "，等延滞解除再开下一轮";
        caution(repeated ? 9 : 0, repeated ? "影刺或延迟补施会重置计时，可能推迟解除结算" : "延滞结束前避免重复施加，否则会重置计时");
      } else if (refresh) {
        add(long ? 6 : 4,"首次延滞后，绝对音准周期补施，剩余时间越长重施收益越高");
        if (has("kaesi")) caution(8,"重复延滞会拖后卡厄斯的解除结算");
      }
      if (repeated && !is("kaesi")) {
        if (enhanced("yi","延滞")) add(2,"翳的影刺锁定已有延滞的目标才会补施");
        if (enhanced("yiermu","延滞")) add(2,"曳尔沐延迟补施一次，不连续自触发");
      }
      if (primary === "延滞" && enhanced("heiyu","浸染") && core.element === "相") {
        if (is("mingyin") && find("heiyu")?.quick && find("heiyu").mark && refresh) {
          rotation.push("明音凛先挂泛音列或铺音域，再换黑羽用「" + find("heiyu").quick + "」攒满环合值，切回明音凛援护命中开浸染");
          participants.add("heiyu");
          sources.set("浸染","heiyu");
          chain.push({rx:"浸染",from:"heiyu",to:"mingyin",method:"assist"});
          add(2,"另用魂相援护补浸染，覆盖明音凛的相伤窗口");
        } else if (find("heiyu")?.quick)
          add(2,"另用黑羽的魂相援护补浸染，覆盖相伤窗口");
      }
    }
    if (primary === "盈蓄") {
      if (enhanced("edjia","盈蓄")) caution(7,"埃德嘉改为一次供能，不能再按每朵花连续回能");
      if (enhanced("zhenhong","盈蓄") && is("zhenhong")) {
        focus += 5;
        if (sources.get("延滞") === "yiermu" && find("yiermu")?.quick)
          caution(1,"曳尔沐需要先在前台提升信号，终结后转后台，不能当作零的盈蓄回复");
        else if (sources.get("延滞") !== "ling" || !find("ling")?.quick)
          caution(10,"替代光位需要另做准备，缺少零的快速启动");
        if (enhanced("mingyin","延滞") && enhanced("yiluoyi","创生")) {
          focus += 2;
          assists.push("明音凛先挂泛音列或音域再交给真红，周期补施可覆盖后续复制株的花，不必切走真红");
        }
        add(4,"独行在真红驻场时追加伤害并叠攻击，触发间隔至少 1 秒");
        caution(0,"终结能量不能替代桀骜斗志，变身后不要换人");
      }
      if (is("xiaozhi") && enhanced("xiaozhi","盈蓄")) add(4,"飞鸟症候群增加前台回能，金谷仍要另攒");
      if (enhanced("yiermu","盈蓄") && core.element === "光") add(4,"中继节点随盈蓄回能叠加光属性伤害");
      if (healOnFlower && !permanent) caution(1,"回复依赖花命中延滞目标，窗口外没有独立治疗");
    }
    // Two separate gauges: never reuse 殷红幻景 for a second reaction.
    const combined = is("canhong") && primary === "浊燃" && sources.get("浊燃") === "canhong"
      && enhanced("lingke","覆纹") && find("lingke")?.shred && core.has("燎原", /魇舞.+追加攻击/);
    if (combined) {
      chain.push({rx:"覆纹",from:"lingke",to:"canhong",method:linkReady?"link":"assist"});
      rotation.push(linkReady ? "灵可用瞬息全频振手选残虹，合击开覆纹，不消耗第二管环合值"
        : "灵可另攒满环合值，手选残虹合击减咒抗，再切残虹援护命中开覆纹");
      participants.add("lingke");
      add(5,"灵可的弱点感应增强覆纹追加，魇舞视为追加攻击");
      if (!linkReady) caution(0,"残虹入战的满环合值只有一次，灵可合击不代替第二次攒满和援护");
      else { access += 2; caution(0,"合击直开覆纹不额外叠加同振"); }
    } else if (linkReady && is("canhong") && primary === "失谐" && enhanced("lingke","覆纹")) {
      chain.push({rx:"覆纹",from:"lingke",to:"canhong",method:"link"});
      rotation.push("灵可用瞬息全频振手选残虹，合击补覆纹");
      add(3,"灵可的觉醒让残虹在失谐后衔接覆纹强化魇舞");
    }
    if (is("dafutier")) {
      const twoAssists = sources.has("浊燃") && sources.has("黯星");
      output = "达芙蒂尔用见此终幕解放左眼，同振满两层后用如响斯应，衔接幻影移行";
      if (has("canhong")) {
        assists.push("残虹负责起手和补持续伤害，幻境连段留到达芙蒂尔的爆发空档");
        if (twoAssists && core.has("同振",/援护技.+叠层/))
          add(3,"浊燃与黯星各由一次援护触发，可在达芙蒂尔爆发前叠满同振");
      }
      if (!twoAssists) caution(0,"这套起手只计算一次援护，需另一次援护才能用强化同振");
    }
    if (is("canhong") && has("dafutier")) {
      const stacked = ((sources.has("浊燃") && sources.has("黯星")) || (combined && !linkReady)) && find("dafutier").has("同振", /援护技.+叠层/);
      if (stacked && !combined) add(3,"两次援护分别叠同振，达芙蒂尔用如响斯应破韧后让残虹进幻境");
      else if (stacked) assists.push("第二次援护是残虹入场，达芙蒂尔即使叠满同振也留到下一次换人再用");
      else caution(0,"达芙蒂尔的同振需要两次实际援护，未满层先交还前台");
      output = "先完成达芙蒂尔的短打和队友增益，再由残虹用绯影闪进幻境，魇舞叠蚀心，临近结束用强化离魂错收尾";
      caution(0,"残虹离场会解除幻境，先完成队友的准备动作");
    }
    if (uses("浊燃")) {
      const stacking = enhanced("canhong","浊燃");
      const word = enhanced("baizang","浊燃");
      if (stacking) add(4,"已有浊燃后再施加持续伤害，残虹最多叠三层，不能自我递归");
      if (word) add(3,"白藏在浊燃目标上生成言灵字才能再施加");
      if (enhanced("zaowu","浊燃")) add(stacking || find("adeler")?.shield ? 4 : 1,
        "早雾按持续伤害种类强化，同种效果的多层只算一种");
      if (enhanced("adeler","浊燃")) add(1,"阿德勒施加随机减益，不保证减抗");
      if (enhanced("huili","浊燃")) add(2,"浊燃伤害可积喝彩，换幕还需满环合值");
    }
    if (uses("黯星")) {
      const feather = enhanced("heiyu","黯星");
      const emotions = enhanced("nixia","黯星");
      if (feather || emotions) {
        add(4, (feather && emotions ? "黑羽和妮夏" : feather ? "黑羽" : "妮夏") + "在黯星结束后按有效累伤结算，补施不递归");
        if (feather && emotions) caution(0,"同类黯星额外结算只取伤害较高的一次，两个比例不能相加");
      }
      if (enhanced("haniya","黯星")) add(2,"哈尼娅的汲取攻击要等黯星结束");
      if (enhanced("fadiya","黯星")) add(1,"法帝娅在黯星结束后汲取生命上限");
      if (enhanced("haiyue","黯星")) add(2,"海月在黯星结束后补三段魂伤");
      if (is("exe") && enhanced("exe","黯星")) {
        add(5,"额外得分把低于 SS 的评分拉到 SS，加快攒帧");
        if (sources.get("黯星") === "heiyu" && find("heiyu")?.mark && find("heiyu").quick) add(4,"黑羽快速开黯星，失乐羽由 Exe 驻场命中触发");
        if (core.has("临时超频", /冷却/)) output += "，残像命中可缩短变轨冷却";
        if (core.has("临时超频", /召唤物.+最多提供2层/) && core.has("量化算法", /所有伤害都属于召唤物/))
          assists.push("Exe 自己能触发临时超频的召唤物增伤，每名触发者最多两层，不预设开场叠满");
        if (core.tiers.some(t => /评分.+不会下降/.test(t.description))) assists.push("已填共鸣解锁本场评分不下降");
        else caution(0,"评分会回落，受击时也会降低");
      }
      if (dualStar) {
        add(is("nixia") ? 5 : 2,"暗位在队，双将让超共感命中也能施加黯星");
        caution(0,"直接施加不等于用援护触发闪将");
      }
    }
    if (primary === "失谐") {
      if (enhanced("dafutier","失谐")) add(3,"达芙蒂尔的破鞘降低倾陷上限，同振只算实际援护次数");
      if (enhanced("anhunqu","失谐")) add(3,"安魂曲的额外伤害要求触发失谐时目标已经倾陷");
      if (!dualStar && access < 2) caution(3,"先为第二次援护预攒环合值，错过重叠就没有失谐");
    }
    if (primary === "覆纹") {
      if (is("lingke") && core.shred) add(3,"手选咒位合击减抗，灵与咒两侧都能触发追加");
      if (enhanced("lingke","覆纹")) add(5,"灵可的弱点感应强化覆纹追加和对该目标的追加攻击");
      if (is("canhong") && core.has("燎原",/魇舞.+追加攻击/)) add(4,"魇舞视为追加攻击，在覆纹内集中输出");
      if (has("lingke") && !linkReady) caution(0,"手选合击对象决定减抗属性，未预设合击直接开环的觉醒");
      if (!["灵","咒"].includes(core.element)) caution(5,"主C自身属性伤害不会触发覆纹追加");
    }
    if (primary === "浸染") {
      if (enhanced("heiyu","浸染")) add(5,"黑羽延长魂相增伤窗口并提高增幅");
      if (is("kaesi") && enhanced("yiermu","延滞")) caution(1,"光位先交给魂位，走浸染，不预支延滞解除伤害");
      if (is("nixia") || is("fadiya")) caution(0,"浸染只强化魂、相异能伤害，心灵伤害另算");
      if (!["魂","相"].includes(core.element)) caution(5,"主C自身属性伤害不吃浸染加成");
    }
    if (nixia) {
      if ((sources.has("黯星") || sources.has("浸染")) && nixia.has("闪将",/援护技/))
        add(2,"魂属性环合由援护触发，可让闪将强化妮夏的魂伤和心灵伤害");
      if (is("nixia")) {
        if (primary === "失谐" && dualStar) output = "超共感后打满三段显现惧形";
        output += relay ? "，留层离场，队友变轨或援护触发心灵的破绽" : "，长按将军消耗凝实情感强化终结";
        if (relay && primary === "浸染") add(3,"留层后用队友技能接力，在浸染里打后台魂伤");
        if (!dark) caution(0,"无暗位，双将不能施加黯星");
        if (find("dafutier")?.has("同振")) add(3,"达芙蒂尔只打短段，把显现惧形窗口留给妮夏");
        if (reserveFeather && sources.get("黯星") !== "heiyu" && find("heiyu").quick) {
          chain.push({rx:"浸染",from:"heiyu",to:candidates("相")[0].id,method:"assist",phase:"relay"});
          add(2,"妮夏留层离场后，黑羽用「" + find("heiyu").quick + "」攒满环合值，切" + candidates("相")[0].name + "援护命中开浸染，强化剩余破绽的魂伤");
        } else if (reserveFeather) caution(0,"另开浸染需重新积攒环合值，不能复用本轮黯星的起手");
        if (relay && find("lingke")?.shred) assists.push("灵可的合击减魂抗只服务魂伤，不能套到心灵伤害上");
      } else if (relay) {
        if (primary === "失谐" && dualStar) rotation.push("妮夏接三段显现惧形留层，再把前台交回" + core.name);
        else if (![...sources.values()].includes("nixia")) rotation.unshift((instantStar ? "妮夏首轮入战已有 100 点逸散思绪" : "妮夏先攒满 100 点逸散思绪") + "，超共感后打三段显现惧形再留层离场");
        caution(2,"妮夏先蓄层再让位，队友的变轨和援护会逐层消耗凝实情感");
      }
      if (relay) caution(0,"先用将军会耗尽同一批层数，协攻不能常驻");
    }

    let crowd = 0;
    for (const c of party) {
      const lead = c === core;
      const duty = c.route?.duty || ({ main:"分段输出", secondary:"副输出", sustain:"生存", support:"辅助" })[c.kind] || "功能位";
      roles[c.id] = lead ? (is("nixia") ? (relay ? "后台破绽" : "前台将军") : "主输出") : duty;
      if (!lead && c.id === "heiyu") roles[c.id] = reserveFeather && sources.get("黯星") !== c.id ? "接力浸染"
        : c.quick && [...sources.values()].includes(c.id) ? "启动协攻" : "协攻增攻";
      if (!lead && is("dafutier") && c.id === "canhong") roles[c.id] = sources.get("浊燃") === c.id ? "浊燃起手" : "持续伤害";
      if (!lead && c.id === "nanali" && !uses("创生")) roles[c.id] = "灵伤短打";
      if (!lead && c.id === "hasuoer" && uses("延滞")) roles[c.id] = "延长延滞";
      if (!lead && c.id === "mingyin" && !uses("延滞")) roles[c.id] = "相伤短打";
      if (!lead && c.id === "nixia" && !relay) roles[c.id] = "魂伤短打";
      if (!lead && c.id === "adeler" && !c.shield) roles[c.id] = "咒位支援";
      if (!lead && (c.id === "yiluoyi" || c.id === "edjia") && !c.heal) roles[c.id] = "功能位";
      if (lead) continue;
      // Skill-supported short windows override generic main/sub labels.
      const short = c.offField || c.canRelay || (c.firstCharge && uses("浊燃"))
        || (c.id === "mingyin" && uses("延滞")) || (c.id === "nanali" && uses("创生"))
        || (c.id === "xun" && uses("创生")) || (c.id === "canhong" && primary === "覆纹")
        || (c.id === "baizang" && uses("浊燃"));
      if (!short && (c.route?.long || (!c.route && c.kind === "main"))) crowd++;
    }
    if (crowd) caution(5 * crowd,"其他驻场输出只放在主C空档，避免抢占前台");
    const counts = {
      secondary: companions.filter(c => c.secondary).length,
      support: companions.filter(c => c.support).length,
      sustain: party.filter(c => c.sustain).length,
      flex: companions.filter(c => !c.secondary && !c.support && !c.sustain).length
    };
    const buffs = companions.filter(c => c.buff);
    const offField = companions.filter(c => c.offField
      && !(c.id === "heiyu" && reserveFeather && sources.get("黯星") !== c.id));
    const shred = companions.find(c => c.shred);
    if (shred) assists.push("灵可手选" + core.name + "合击降低" + core.element + "抗性，自动模式默认选首位");
    if (find("zaowu")?.has("一口吞食",/吸附/) && ["exe","lingke","bohe","mingyin"].includes(core.id)) {
      add(2,"早雾可聚拢小怪，首领不预设压制或减防");
    }
    if (buffs.length) assists.push("增攻时机为" + buffs.map(c => c.buffNote).join("、") + "，短时增益靠近输出段释放");
    if (!is("yiermu") && find("yiermu")?.has("一如昨日光景",/追加攻击伤害提升/)) {
      const move = is("canhong") && core.has("燎原",/魇舞.+追加攻击/) ? "残虹的魇舞"
        : is("lingke") && core.has("超负荷共鸣",/援护技.+追加攻击/) ? "灵可领域内视为同频合击的援护"
        : is("nanali") && core.has("绝对「公正」的决斗",/追加攻击/) ? "娜娜莉权柄下由环合伤害触发的追击" : "";
      if (move) add(3,move + "可吃到曳尔沐终结的追加攻击增伤");
    }
    if (offField.length) assists.push(names(offField) + "可在主输出期间协攻");
    if (shares.length && !permanent) caution(0,"分摊依赖剩余生命，不能替代独立治疗");
    if (is("baizang") && !healers.length) caution(3,"白藏需要管理耗血，本队没有独立治疗");
    if (primary && !access) caution(0,"需要提前攒满环合值，普通换人不会直接触发");
    if (!protections.length && !party.some(c => c.sustain))
      caution(0,"没有独立治疗或护盾，需要自行躲开关键攻击");

    const setup = Math.min(4, access) * 2;
    // A targeted resistance debuff is a separate benefit even when reaction
    // synergy is already capped. It affects only the elemental part of mixed damage.
    const resistance = !shred ? 0 : is("nixia") || is("fadiya") ? 1 : 2;
    const utility = resistance + Math.min(2,buffs.length)*2 + Math.min(2,offField.length + Number(Boolean(relay && !is("nixia"))))*2
      + (counts.support ? 2 : 0) + (counts.secondary ? 1 : 0);
    const safety = healers.length ? 6 : shields.length ? 5 : shares.length ? 3 : counts.sustain ? 5 : healOnFlower ? 2 : 0;
    const synergy = Math.min(15,link);
    const assessment = assessLineup({core,party,primary,sources,enhanced,relay,dualStar,crowd,fit,combined});
    if (assessment.leadMode === "support") roles[core.id] = core.route?.duty || "支援";
    if (assessment.leadMode === "manual" && core.id === "dafutier") roles[core.id] = "破韧爆发";
    const quality = focus + setup + synergy + utility + safety - cost;
    // Use documented, unlocked resonance milestones as a tie-break, never a fixed
    // per-level damage bonus. Ownership of a signature arc is only a preference.
    const investmentNotes = [];
    const investment = party.reduce((sum,c) => {
      const unlocked = c.tiers.filter(r => {
        if (Number(r.level) !== 6) return true;
        if (c.id === "lingke") return ["咒","灵"].includes(core.element);
        if (c.id === "adeler") return core.element === "咒" && c.shield;
        if (c.id === "jiuyuan") return core.element === "灵";
        if (c.id === "yi" || c.id === "kaesi") return core.element === "相";
        if (c.id === "haiyue") return core.element === "魂";
        if (c.id === "hasuoer") return c === core;
        if (c.id === "ling") return participants.has("ling");
        if (c.id === "dafutier") return core.element === "暗";
        return true;
      });
      if (unlocked.length) {
        const level = Math.max(...unlocked.map(r => Number(r.level)));
        investmentNotes.push(c.name + "（共鸣 " + level + "）");
        if (c === core && is("mingyin") && unlocked.some(r=>/进入战斗时立即充满「弦能」/.test(r.description)))
          assists.push("共鸣可在开场充满弦能，仍须先用律动音浪建立形态");
        if (c === core && is("nixia") && unlocked.some(r=>/释放「变轨技能：诱发恐惧」.+决心/.test(r.description)))
          assists.push("共鸣可额外积累决心与重塑的自我，同一层凝实情感仍只消耗一次");
      }
      if (c.investment.hasSignatureArc) investmentNotes.push(c.name + "（专属弧盘）");
      return sum + unlocked.length + Number(c.investment.hasSignatureArc);
    },0);
    if (sleep?.investment.copiedSkill && is("anhunqu")) output = "已装备复制技，用终结挂噩梦，再以普攻第五段衔接，不能再用起床气直连";
    if (instantStar && is("nixia")) output = output.replace("攒满 100 点逸散思绪后","入战满思绪直接");
    return { valid:true, ...assessment, quality, investment, investmentNotes, roles, counts, output, survival, assists, cautions,
      chain, relay:Boolean(relay),
      openerId:sources.values().next().value || "",
      rotation:rotation.join("。"), components:{focus,setup,synergy,utility,safety,cost} };
  }

  return { create, isPlayable, leadMode };
})();
