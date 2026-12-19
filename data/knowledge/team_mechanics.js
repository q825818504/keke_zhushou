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

  // Read the effective skills/parameters after application of maintainer overrides.
  // City skills, unselected awakenings, and weapon suggestions grant no combat effect.
  function actor(name, data, kind, investment) {
    const id = data.id;
    const knowledge = data.knowledge || {};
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
    const buffNote = buff ? name + trigger + (fixed ? "（" + duration[0] + "）" : "") : "";
    const shred = id === "lingke" && has("精确调频", /抗性/);
    const mark = id === "heiyu" && has("葬羽冥", /失乐鸟/);
    const offField = mark || id === "haniya" && has("静默月林的守护者", /合奏/)
      || id === "yiermu" && has("一如昨日光景", /追忆/) || id === "lingke" && has("恶灵CQC", /小贞/);
    const tiers = (knowledge.resonance || []).filter(r => Number(r.level) > 0 && Number(r.level) <= investment.resonance);
    return { id, name, element: data.element, kind, route, has, heal, shield, share, buff, buffNote, shred, mark, offField,
      quick, investment, tiers,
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
      if (isPlayable(data.id)) cast.set(data.id, actor(name, data, getKind(data), getInvestment(name)));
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
      return { ...mechanics, primary, openerIds, profile: { attrs, reactions: possible.map(r => r.name),
        adjacentPairs: possible.filter(r => r.attrs.length === 2).map(r => r.name),
        derivedReactions: possible.filter(r => r.attrs.length === 3).map(r => r.name) } };
    }
    return { analyze };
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

    const rotation = [];
    const participants = new Set();
    const sources = new Map();
    const opener = find(editorial.opener_id);
    const reserveFeather = is("nixia") && relay && primary === "黯星" && enhanced("heiyu","浸染");
    let access = 0;
    const candidates = element => party.filter(c => c.element === element);
    // Use a fast gauge source or a prepared gauge, then switch to a compatible receiver.
    // Chained effects still require two separate hits on the same target.
    function path(rx, from, to, preferReceiver, preferredSource) {
      const source = preferredSource || candidates(from).sort((a,b) => Number(!!b.quick) - Number(!!a.quick)
        || Number(b.firstCharge) - Number(a.firstCharge)
        || Number(a === core) - Number(b === core)
        || Number(a.canRelay && relay) - Number(b.canRelay && relay))[0];
      const receiver = candidates(to).find(c => c.id === preferReceiver)
        || candidates(to).find(c => c === core) || candidates(to)[0];
      if (!source || source.element !== from || !receiver) return false;
      sources.set(rx,source.id);
      participants.add(source.id);
      participants.add(receiver.id);
      const fast = source.quick || source.firstCharge;
      const method = source.quick ? "用「" + source.quick + "」攒满" : source.firstCharge ? "用入战被动或手动攒满"
        : source.id === "haniya" && source.offField ? "先预攒，放音箱后用普攻补满" : "用普攻或技能攒满";
      const target = receiver.id === "exe" ? " " + receiver.name + " " : receiver.name;
      rotation.push(source.name + method + "环合值，切" + target + "援护命中开" + rx);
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
        rotation.unshift("妮夏先攒满 100 点逸散思绪");
        rotation.push("趁浊燃仍在，用双将让超共感命中同一目标施加黯星");
        // A prepared 超共感 saves one assist but costs 100 逸散思绪.
        access += 1;
      } else if (!path("黯星","魂","暗")) return conflict("失谐缺少暗魂黯星入口。");
      rotation.push("同一目标的两种状态重叠才触发失谐");
    } else if (edges) {
      let [from,to] = edges;
      const reverse = opener ? opener.element === to : core.element === from
        && (is("xun") || reserveFeather || !candidates(from).some(c => c.quick || c.firstCharge));
      if (reverse) [from,to] = [to,from];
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
      if (primary === "延滞" && enhanced("heiyu","浸染") && core.element === "相")
        add(2,"另用黑羽的魂相援护补浸染，覆盖相伤窗口");
    }
    if (primary === "盈蓄") {
      if (enhanced("edjia","盈蓄")) caution(7,"埃德嘉改为一次供能，不能再按每朵花连续回能");
      if (enhanced("zhenhong","盈蓄") && is("zhenhong")) {
        focus += 5;
        if (!find("ling")?.quick) caution(10,"替代光位需要另做准备，缺少零的盈蓄回复");
        add(4,"独行在真红驻场时追加伤害并叠攻击，触发间隔至少 1 秒");
        caution(0,"终结能量不能替代桀骜斗志，变身后不要换人");
      }
      if (is("xiaozhi") && enhanced("xiaozhi","盈蓄")) add(4,"飞鸟症候群增加前台回能，金谷仍要另攒");
      if (enhanced("yiermu","盈蓄") && core.element === "光") add(4,"中继节点随盈蓄回能叠加光属性伤害");
      if (healOnFlower && !permanent) caution(1,"回复依赖花命中延滞目标，窗口外没有独立治疗");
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
      if (has("lingke")) caution(0,"手选合击对象决定减抗属性，未预设合击直接开环的觉醒");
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
        if (reserveFeather && sources.get("黯星") !== "heiyu" && find("heiyu").quick)
          add(2,"妮夏留层离场后，黑羽用「" + find("heiyu").quick + "」攒满环合值，切" + candidates("相")[0].name + "援护命中开浸染，强化剩余破绽的魂伤");
        else if (reserveFeather) caution(0,"另开浸染需重新积攒环合值，不能复用本轮黯星的起手");
        if (relay && find("lingke")?.shred) assists.push("灵可的合击减魂抗只服务魂伤，不能套到心灵伤害上");
      } else if (relay) {
        if (primary === "失谐" && dualStar) rotation.push("妮夏接三段显现惧形留层，再把前台交回" + core.name);
        else if (![...sources.values()].includes("nixia")) rotation.unshift("妮夏先攒满 100 点逸散思绪，超共感后打三段显现惧形再留层离场");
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
    if (shred) add(2, "灵可手选" + core.name + "合击降低" + core.element + "抗性，自动模式默认选首位");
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

    const setup = Math.min(4, access) * 2;
    const utility = Math.min(2,buffs.length)*2 + Math.min(2,offField.length + Number(Boolean(relay && !is("nixia"))))*2
      + (counts.support ? 2 : 0) + (counts.secondary ? 1 : 0);
    const safety = healers.length ? 6 : shields.length ? 5 : shares.length ? 3 : counts.sustain ? 5 : healOnFlower ? 2 : 0;
    const synergy = Math.min(15,link);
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
    return { valid:true, quality, investment, investmentNotes, roles, counts, output, survival, assists, cautions,
      openerId:sources.values().next().value || "",
      rotation:rotation.join("。"), components:{focus,setup,synergy,utility,safety,cost} };
  }

  return { create, isPlayable };
})();
