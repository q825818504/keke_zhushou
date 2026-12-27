// Trusted combat rules shared by the desktop client and the guide editor.
// A numbered awakening is a choice, not a prerequisite chain. Persist its name so
// a reordered/removed node cannot silently select a different effect.
window.KekeTeamRotation = (() => {
  "use strict";

  function nodes(data) {
    return (data?.knowledge?.awakenings || []).slice(0,6).map((a,i) => ({
      name:String(a?.name || "").trim(), number:i+1, description:String(a?.description || "")
    })).filter(a => a.name && a.description.trim());
  }
  function normalize(data, value) {
    const selected = new Set(Array.isArray(value?.awakenings) ? value.awakenings : []);
    const awakenings = nodes(data).filter(a => selected.has(a.name)).map(a => a.name);
    const count = Number(value?.resonance);
    // Old saves only tell us how many slots are unlocked, never which ones.
    return {resonance:Math.max(awakenings.length,Number.isInteger(count) ? Math.min(6,count) : 0),
      awakenings, copiedSkill:data?.id === "anhunqu" && value?.copiedSkill === true,
      hasSignatureArc:Boolean(value?.hasSignatureArc)};
  }
  function preview(data, requirements) {
    const matching = Array.isArray(requirements) ? requirements.filter(r => r?.character_id === data.id) : [];
    return normalize(data,{copiedSkill:matching.some(r=>r.skill === "恶魔的礼物"), awakenings:matching.map(r => r.awakening),
      resonance:matching.some(r => r.resonance === 6) ? 6 : matching.some(r => r.resonance === 3) ? 3 : 0});
  }
  // Only grant an operation when both the named effect and its trigger are still
  // documented. Level counts and a skill of the same element do not grant it.
  const triggers = {
    "向全频段呼唤爱！": /瞬息全频振.+触发环合/,
    "将孤岛彼此相连！": /刷新.+冷却/,
    "早起出勤之咏": /恶魔的礼物.+5秒.+无需累积.+援护技/,
    "冰淇淋在烈阳中融化": /第5段.+结算.+噩梦/,
    "星坠于初春的雪": /进入战斗.+100点.+逸散思绪/,
    "一支特别的歌": /援护技.+华彩/,
    "精英快递员": /首次长按.+6层/,
    "伪原点": /罪业清偿.+罪状.+上限/,
    "重复囚徒困境": /入战后获得满额.+臆想/,
    "失觉性的崩落": /浮空.+蓄满.+冷却/,
    "坏骨头": /全队攻击持续时间延长至25秒/,
    "传说！后排靠窗的故乡": /持续时间增加4秒/,
    "404 遥望一座孤岛": /错视幻觉.+暴击伤害/,
    "梦魇生花": /激活.+血宴入梦时/,
    "渊底之吻": /浊燃.+覆纹.+蓄焰/,
    "花开见血": /首次命中.+倾陷/,
    "for 永远一起玩": /数据穿透.+暗属性抗性/,
    "垂目须臾": /完成记录.+60秒/,
    "因为是家人": /权柄.+延长至15秒/,
    "304 今日一如往昔": /进入战斗.+环合值.+100点/,
    "301 您访问的地址已被永久转移": /错视幻觉.+追加攻击/,
    "特遣行动": /极限反击.+重置.+冷却/,
    "往日赋格": /华彩唱段.+立即获得10层/,
    "机械游行": /未能.+幻影移行.+蓄满充能/,
    "造物之众": /洞察.+上限2层/,
    "诸法空相": /明悟之慧佑.+延长至12秒/,
    "探悉天职": /铭隙鉴刻.+额外获得8点/,
    "敬此月色": /判予秋.+提升至16秒/,
    "决战！终将到来的黎明": /咕咕子.+冷却时间减少4秒/,
    "尚在实习的异象猎人": /狂流.+冷却延长最多3秒/,
    "闹钟响彻四方": /援护技.+持续15秒/,
    "威严赫赫番茄酱大王": /噩梦.+延长至6秒/,
    "耳机里的底噪声": /同调共振.+暴击伤害提升.+15秒/,
    "划定常规的决议": /尾追.+延长至12秒/,
    "叛逃者": /万火归一.+消耗所有.+恶意/,
    "烂柯人": /魂、相、暗.+抗性降低.+25秒/,
    "日记的空白页": /入战.+100%.+金谷/,
    "无色": /万象澄寂.+20层/,
    "夕阳下的海滩": /切换角色.+威慑凝视/,
    "目": /援护技.+同振/
  };
  function choices(data, investment) {
    const selected = new Set(investment.awakenings || []);
    const available = nodes(data);
    const taken = available.filter(n => selected.has(n.name));
    const awake = name => taken.some(n => n.name === name &&
      (!Object.hasOwn(triggers,name) || triggers[name].test(n.description)));
    return {nodes:available, taken, awake};
  }

  function requirements(input, party) {
    const required = [], missing = [], seen = new Set();
    const fail = error => ({error:"觉醒要求无效，" + error});
    if (input === undefined) return {required,missing};
    if (!Array.isArray(input) || input.length > 29) return fail("请按队内角色重新选择。");
    for (const entry of input) {
      const member = party.find(c => c.id === entry?.character_id);
      if (!member) return fail("要求的角色不在队内。");
      const copy = entry.skill === "恶魔的礼物" && member.id === "anhunqu";
      if (copy && Object.keys(entry).length === 2) {
        if (!member.has("起床气加载中",/恶魔的礼物/) || seen.has("copy")) return fail("请核对安魂曲的复制技巧。");
        seen.add("copy");
        const label = member.name + " · 已装备恶魔的礼物";
        required.push(label);
        if (!member.investment.copiedSkill) missing.push(label);
        continue;
      }
      const isNode = typeof entry.awakening === "string" && entry.awakening.trim();
      if (Object.keys(entry).length !== 2 || (!isNode && ![3,6].includes(entry.resonance)))
        return fail("每条需指定一项觉醒或共鸣节点。");
      const node = isNode && member.nodes.find(n => n.name === entry.awakening);
      if (isNode && (!node || (Object.hasOwn(triggers,node.name) && !triggers[node.name].test(node.description))))
        return fail(member.name + "的节点或触发条件已变更。");
      if (!isNode && !member.resonanceLevels.includes(entry.resonance)) return fail(member.name + "没有该共鸣节点。");
      const label = member.name + (isNode ? " · 觉醒 " + node.number + "「" + node.name + "」" : " · 共鸣 " + entry.resonance);
      const key = member.id + "/" + (isNode ? node.name : "resonance");
      if (seen.has(key)) return fail(member.name + "的要求重复。");
      seen.add(key);
      required.push(label);
      if (isNode ? !member.awake(node.name) : member.investment.resonance < entry.resonance) missing.push(label);
    }
    return {required,missing};
  }

  // Timeline rows are generated only for shortlisted teams. Reuse the exact source,
  // recipient and activation recorded by the scorer, including manually chosen openers.
  function plan(core, party, analysis, durations) {
    if (!analysis.valid || analysis.missingRequirements.length) return null;
    const get = id => party.find(c => c.id === id);
    const enabled = (id,name) => Boolean(get(id)?.awake(name));
    const hasTier = (id,level,pattern) => get(id)?.tiers.some(t => Number(t.level) === level && pattern.test(t.description));
    const name = id => get(id).name;
    const lead = core.id;
    const relay = analysis.relay;
    const chain = analysis.chain;
    const need = rx => chain.some(edge => edge.rx === rx);
    const setup = new Map(), hints = new Map();
    const windows = [...new Set(chain.map(e=>e.rx))].filter(rx=>durations[rx]).map(rx=>rx+" "+durations[rx]);
    function effect(id, node, tip, fallback = "") {
      const actor = get(id);
      const item = actor?.nodes.find(n => n.name === node);
      if (!item || (Object.hasOwn(triggers,node) && !triggers[node].test(item.description))) return false;
      const label = actor.name + " · 觉醒 " + item.number + "「" + node + "」";
      if (actor.awake(node)) setup.set(label,tip);
      else if (fallback) hints.set(label,fallback);
      return actor.awake(node);
    }
    function cycle(first) {
      const rows = [], prepared = new Set(), charged = new Set();
      const edges = first ? chain : chain.map(e=>e.repeatMethod ? {...e,method:e.repeatMethod} : e);
      const acted = id => rows.some(r => r.id === id);
      let assists = 0, emotions = 0, thoughtReady = false, empathy = false;
      const action = (key,text,extra) => ({key,text,...extra});
      const normal = text => action("A",text);
      const hold = text => action("长A",text);
      const skill = text => action("E",text);
      const long = text => action("长E",text);
      const ult = text => action("Q",text);
      const check = text => action("条件",text);
      function step(id, phase, ...actions) {
        const actor = get(id);
        if (!actor) throw Error("排轴角色不在队内 " + id);
        const entries = actions.filter(Boolean);
        if (!entries.length) return;
        if (id !== "nixia" && emotions && entries.some(a=>a.key==="E" || a.key==="长E" || a.key==="援")) {
          entries.push(check("每次变轨或援护消耗 1 层，最多 3 层破绽"));
          emotions = 0;
        }
        const prev = rows.at(-1);
        if (prev?.id === id && !entries[0].reaction) {
          prev.actions.push(...entries);
          if (phase === "主攻") prev.phase = phase;
        } else rows.push({id,name:actor.name,slot:party.indexOf(actor)+1,phase,actions:entries});
      }
      const star = edges.find(e=>e.method === "empathy");
      const tuneTarget = lead === "lingke" ? party.find(c=>c.element==="咒" || c.element==="光") || party.find(c=>c!==core) : core;
      const withNixia = Boolean(get("nixia"));
      const realEntry = id => edges.some(e=>e.to === id && ["assist","gift"].includes(e.method));
      const dpsSupport = id => id !== lead && get(id);
      const actualReaction = id => edges.some(e=>e.from === id || e.to === id);
      function thought() {
        if (thoughtReady || empathy) return;
        const free = effect("nixia","星坠于初春的雪","首轮入战即有 100 思绪，后续要重新积攒","首轮可省去思绪准备，后续仍要积攒");
        if (!first || !free) step("nixia","准备",skill("诱发恐惧命中"),normal("穿插普攻，技能转好补至 100 思绪"));
        thoughtReady = true;
      }
      function nitsa(id) {
        thought();
        step(id,relay ? "接力" : "主攻",!empathy && skill(first && enabled(id,"星坠于初春的雪") ? "入战满思绪，直接开超共感" : "满 100 思绪开超共感"),skill("显现惧形 × 3，攒 3 层"),
          relay ? check("留层离场，不打将军") : hold("将军消耗 3 层"),!relay && ult("心渊的囚兽"));
        if (relay) emotions = 3;
        prepared.add(id);
        empathy = true;
      }
      function blackFeather(id) {
        const longBuff = effect(id,"坏骨头","全队攻击增益延至 25 秒，变身时长不变");
        if (lead !== id) {
          step(id,"增益",check("终结就绪时"),ult("变身增攻 " + (longBuff ? 25 : 15) + " 秒"),ult("万火归一退形"));
        }
        step(id,"铺垫",skill("常态葬羽冥挂失乐羽"));
      }
      function signal(id) {
        const teamCrit = effect(id,"404 遥望一座孤岛","先消耗错视幻觉再开终结，让全队获得暴伤");
        const followUp = effect(id,"301 您访问的地址已被永久转移","终结前先消耗错视幻觉，再转后台强化追加攻击");
        const crit = teamCrit || followUp;
        step(id,"增益",skill("离去的人们"),!realEntry(id) && skill("弱信号时接不连续的存在"),
          crit && normal("中等信号打完 3 段"),crit && skill("对你说再见，消耗错视幻觉"),
          ult(crit ? "消耗后再开一如昨日光景" : "一如昨日光景增攻"));
      }
      function melody(id) {
        step(id,"铺垫",skill("点按挂泛音列，对群改长按铺音域"));
      }
      function lingke(id,partner,rx) {
        const reset = effect(id,"将孤岛彼此相连！","开启共鸣领域会刷新瞬息全频振");
        const direct = Boolean(rx);
        const resonance = hasTier(id,6,/共鸣领域.+持续时间延长/);
        const domain = ult(resonance ? "共鸣领域延长 5 秒" : "展开共鸣领域");
        const use = skill("瞬息全频振，手选" + name(partner));
        step(id,"合击",!direct && !reset && domain, use,
          direct && action("合击",rx + " · 无需换人援护",{reaction:rx,method:"link",partner}),
          (direct || reset) && domain, reset && check("终结已刷新 E，按需再放"));
      }
      function mirror(id) {
        const refill = effect(id,"垂目须臾","完成记录后若触发快速回能，等其结束再消耗，60 秒内仅一次");
        step(id,"记录",check("时计大于 60 时"),skill("今景复映，5 秒内接不同队友的变轨或援护"),
          refill && check("快速回能时避免再次消耗"));
      }
      function paper(id) {
        step(id,"铺垫",normal("言行合一至第 3 段"),hold("无讳之语"),skill("如此罪状生成言灵字"));
      }
      function pack(id) {
        const fast = effect(id,"精英快递员","入战首次长按 E 直接获得 6 层闪送之力","首次长按 E 可以省去分次积攒");
        step(id,"准备",first && fast ? long("首次直接拿 6 层闪送") : skill("空中指令积攒闪送之力"));
      }
      function dancer(id) {
        const surge = effect(id,"一支特别的歌","援护入场即有 5 秒华彩，已开启时可延长");
        const boost = effect(id,"往日赋格","华彩唱段立即获得 10 层渐强，优先开变轨");
        if (surge && !boost && realEntry(id)) step(id,"接力",normal("援护已开华彩，先打水母弹"),skill("华彩将结束时接华彩唱段"));
        else step(id,"铺垫",skill("华彩唱段"),normal("让水母弹持续命中"));
      }
      function crowd(id) {
        const reset = effect(id,"失觉性的崩落","成功浮空才充满并刷新终结，对强敌不预设触发");
        step(id,"聚怪",!reset && ult("全队增攻"),long("噬重聚怪"),reset && check("浮空成功才会刷新 Q"),
          reset && ult("就绪后增攻，首领按正常充能"));
      }
      function psycho(id) {
        const instant = effect(id,"重复囚徒困境","开场臆想已满，后续可在后台恢复");
        step(id,"增益",skill("点按治疗并增攻"),first && instant && ult("臆想已满，可开象牙门"));
      }
      function speaker(id) {
        const extra = effect(id,"传说！后排靠窗的故乡","音箱持续时间延长 4 秒");
        if (!first) effect(id,"决战！终将到来的黎明","音箱冷却缩短 4 秒，续轮按实际图标补放");
        step(id,"增益",ult("开启强化领域"),skill(extra ? "放音箱，持续时间 +4 秒" : "放音箱，贴近输出段"));
      }
      function blade(id) {
        const boosted = effect(id,"目","强化每次援护带来的同振收益，仍须叠满两层");
        effect(id,"机械游行","幻影移行未能成功承轨反击时，末段可给下一次终结充满能量");
        effect(id,"造物之众","再次开终结可将洞察叠到两层，同一目标脱战或死亡会清除");
        if (assists >= 2) {
          step(id,"破韧",ult("见此终幕开左眼"),skill("两层同振 · 如响斯应"),check("左眼期间衔接幻影移行"));
        } else {
          step(id,"破韧",ult("见此终幕施加洞察"),
            check("同振未满时留 E，补足两次实际援护再用如响斯应" + (boosted ? "，觉醒不减层数要求" : "")),
            check("左眼期间可用幻影移行"));
        }
      }
      function nightmare(id) {
        if (realEntry(id)) effect(id,"闹钟响彻四方","援护入场后的 15 秒内优先输出");
        effect(id,"威严赫赫番茄酱大王","噩梦持续时间延长至 6 秒");
        const settle = effect(id,"冰淇淋在烈阳中融化","用普攻第五段结算已积累的噩梦");
        if (get(id).investment.copiedSkill) {
          step(id,"挂噩梦",ult("最终审判挂噩梦"),normal(settle ? "连打至第 5 段结算噩梦" : "普攻至第 5 段"));
          return;
        }
        step(id,"挂噩梦",settle && ult("最终审判先叠噩梦"),skill("起床气加载中"),
          normal(settle ? "直连第 5 段结算噩梦" : "直连第 5 段"), !settle && ult("最终审判补噩梦"));
      }
      function shield(id) {
        const free = effect(id,"无色","终结先补 20 层业，再用变轨消耗");
        const longer = effect(id,"诸法空相","护盾持续时间延至 12 秒");
        step(id,"保护",free ? ult("万象澄寂补业") : normal("短打积业"),skill(longer ? "诛恶护持 · 12 秒盾" : "诛恶护持上盾并挂持续伤害"));
      }
      function prep(id) {
        if (prepared.has(id)) return;
        prepared.add(id);
        switch (id) {
          case "zaowu": return crowd(id);
          case "yiluoyi": return psycho(id);
          case "adeler": return shield(id);
          case "heiyu": return blackFeather(id);
          case "haniya": return speaker(id);
          case "mingyin": return melody(id);
          case "yiermu": return signal(id);
          case "lingke": return lingke(id,tuneTarget.id);
          case "xun": return mirror(id);
          case "nixia": return nitsa(id);
          case "hasuoer": return pack(id);
          case "haiyue": return dancer(id);
          case "dafutier": return blade(id);
          case "baizang": return paper(id);
          case "anhunqu": return nightmare(id);
          case "ling": return step(id,"起手",skill("铭隙鉴刻"));
          case "jiuyuan": return step(id,"铺垫",skill("情报猎手缔约"),ult("终局清账统一清算"));
          case "edjia": return step(id,"治疗",skill(effect(id,"尚在实习的异象猎人","持续引导增加的冷却最多 3 秒") ?
            "按需维持狂流，额外冷却最多 3 秒" : "狂流短引导，避免延长冷却"));
          case "fadiya": return step(id,"分摊",skill("破灭体验"),check("留意血量，别提前开敌神者"));
          case "canhong": return step(id,"短打",normal("燎原短打，保留幻境给独立窗口"));
          case "bohe": return step(id,"短打",skill("超级连风爪"),ult("霹雳疾风斩"));
          case "nanali": return step(id,"助战",ult("召唤副手"),normal("短打，换人前不开权柄"));
          case "kaesi": return step(id,"短打",skill("疑点锁定挂追缉许可"));
          case "yi": return step(id,"短打",ult("群犬吠形"),skill("潜影追击挂影刺，切人前打完"));
          case "exe": return step(id,"短打",normal("连击攒到 10 帧以上"),skill("数据穿透导出残像"));
          case "xiaozhi": return step(id,"短打",normal("积金谷"),skill("点按空仓，保留后续次数"));
          case "zhenhong": return step(id,"短打",skill("高速突破，切人前不变身"));
          case "huili": return step(id,"铺垫",check("先攒喝彩，满足换幕条件后再交接"));
          default: return step(id,"准备",check("按当前攻略完成准备，不预设特殊技能"));
        }
      }

      // Spend a real gauge before each QTE. Direct applications never increment
      // the assist counter. A copied-skill switch only waives one gauge per window.
      function gauge(id) {
        const c = get(id);
        const instantSignal = id === "yiermu" && first && !charged.has(id) &&
          effect(id,"304 今日一如往昔","入战满环仅一次。需先消耗错视幻觉时保留铺垫，续轮用离去的人们");
        if (instantSignal && !enabled(id,"404 遥望一座孤岛") && !enabled(id,"301 您访问的地址已被永久转移")) {
          step(id,"起手",check("入战效果就绪时已有 100 环合值"),ult("一如昨日光景增攻"));
          prepared.add(id);
        } else if (first && c.firstCharge && !charged.has(id)) {
          step(id,"起手",check("殷红幻景就绪时，入战 100 环合值"));
        } else if (c.quick && !charged.has(id)) {
          if (!prepared.has(id)) prep(id);
          step(id,"起手",check(c.quick + "命中，确认环合值已满"));
        } else {
          if (dpsSupport(id) && !prepared.has(id) && !["dafutier","xun"].includes(id)) prep(id);
          step(id,"攒环",normal("普攻或可用技能补至 100 环合值"));
        }
        charged.add(id);
      }
      function reaction(edge) {
        const {from,to,rx,method} = edge;
        if (method === "link") {
          lingke("lingke",to,rx);
          prepared.add("lingke");
          return;
        }
        if (method === "empathy") {
          step("nixia","叠加",action("E",(first && enabled("nixia","星坠于初春的雪") ? "入战满思绪，" : "") +
            "超共感命中同一目标，双将施加黯星",{reaction:rx,method}));
          empathy = true;
          if (relay) nitsa("nixia");
          return;
        }
        if (method === "gift") {
          step(to,"复制",skill("恶魔的礼物，确认免攒环效果就绪"));
          step(from,"过渡",check("短切，不必攒环，立即回安魂曲"));
        } else gauge(from);
        assists++;
        step(to,"援护",action("援",(method === "gift" ? "5 秒内切回" : "头像律动时切入") +
          "，命中" + (analysis.primary==="失谐" ? "同一目标" : "") + "开" + rx,{reaction:rx,from,method}));
      }

      // Prepare personal resources before a reaction with a short overlap window.
      if (withNixia) {
        if (star || lead === "nixia") {
          if (!(first && enabled("nixia","星坠于初春的雪"))) thought();
          else {
            effect("nixia","星坠于初春的雪","入战已有 100 思绪，首轮直接用超共感");
            thoughtReady = true;
          }
        } else nitsa("nixia");
      }
      if (lead === "zhenhong") {
        const bank = effect(lead,"夕阳下的海滩","退场保留威慑凝视并在后台积累，不保留变身");
        step(lead,"蓄力",skill("高速突破"),normal("补足桀骜斗志，先不变身"),bank && check("保留凝视退场"));
      }
      if (lead === "xiaozhi") {
        const full = effect(lead,"日记的空白页","首轮自带满额金谷，仍需变轨次数","入战首轮可省去积攒金谷");
        step(lead,"准备",first && full ? check("入战已满金谷") : normal("失乡剑术命中积金谷"),check("留足最多 3 次变轨"));
      }
      if (lead === "hasuoer") { pack(lead); prepared.add(lead); }
      if (get("xun")) prep("xun");
      const short = ["haniya","adeler","lingke"];
      const deferred = id => actualReaction(id) || short.includes(id);
      for (const c of party) {
        if (c.id !== lead && !deferred(c.id)) prep(c.id);
      }
      // If the secondary gauge is slow, bank it before the first assist. Do
      // not spend it on a different QTE while preparing the first half.
      const second = edges[1];
      if (analysis.primary === "失谐" && second?.method === "assist" && !get(second.from).quick) {
        step(second.from,"预攒",normal("先攒环合值，接近满值时停手"),check("留给黯星，切人时别提前触发援护"));
      }
      const interruptible = edges.filter(e=>e.method !== "link");
      const onlyLink = edges.length && !interruptible.length;
      const freeReturn = edges.find(edge=>edge.method==="gift");
      if (freeReturn) {
        const before = new Set(["lingke","haniya","adeler",freeReturn.from]);
        for (const id of before) {
          if (dpsSupport(id) && id!=="canhong" && !edges.some(e=>e.method==="link" && e.from===id)) prep(id);
        }
      }
      if (lead === "nixia" && star && !relay) {
        const burn = edges[0].from;
        if (edges[0].method === "assist" && (!first || !get(burn).firstCharge))
          step(burn,"预攒",normal("先攒到接近满环，再铺短时增益"));
        for (const id of short) if (dpsSupport(id) && !actualReaction(id)) prep(id);
      }
      for (const [index,edge] of edges.entries()) {
        if (edge.phase === "relay") continue;
        if (edge.rx === "浸染" && lead === "mingyin" && need("延滞") && !prepared.has(lead)) prep(lead);
        if (edge.method === "link" && !onlyLink && edge.rx === "覆纹") {
          for (const id of short) if (dpsSupport(id) && !actualReaction(id)) prep(id);
        }
        reaction(edge);
        const {to,rx,method} = edge;
        if (method === "assist" || method === "gift") {
          const returns = edges.slice(index+1).some(e=>e.to === to && ["assist","gift"].includes(e.method));
          const follows = edges[index+1]?.from === to;
          // A direct second state should land immediately, before a long dark attack string.
          if (to !== lead && !returns && !follows && !prepared.has(to) && edges[index+1]?.method !== "empathy") prep(to);
        }
        if (rx === "延滞" && analysis.primary === "盈蓄")
          step(to,"衔接",check("创生花命中同一延滞目标时，让" + core.name + "在场接能量"));
      }
      // Never spend the opening grant twice or silently omit a fourth member.
      for (const id of short) if (dpsSupport(id) && !prepared.has(id)) prep(id);
      for (const c of party) {
        if (c.id !== lead && !acted(c.id) && !edges.some(e=>e.phase==="relay" && [e.from,e.to].includes(c.id))) prep(c.id);
      }
      if (dpsSupport("xun") && need("创生"))
        step("xun","时停",check("已有创生株且时计充满时"),ult("浮世来潮复现记录"),normal("时停结束才换人"));

      function finish(id) {
        switch (id) {
          case "canhong": {
            const burn = actualReaction(id) && edges.some(e=>[e.from,e.to].includes(id) && ["覆纹","浊燃"].includes(e.rx))
              && effect(id,"渊底之吻","本人参与浊燃或覆纹后再交终结，蓄焰至多一层");
            const early = effect(id,"梦魇生花","终结就绪即激活血宴，可以提前收尾","充满终结能量即激活血宴，无须等强化离魂错");
            const fall = effect(id,"花开见血","强化绯影闪首次命中可倾陷目标时生效，角色均衡模式首领例外");
            step(id,"主攻",normal("燎原第 1 或 2 段"),hold("绰影"),skill(fall ? "强化绯影闪，抢首破" : "强化绯影闪入幻境"),
              normal("魇舞打完 4 段，叠蚀心"),early ? check("终结已亮可提前收尾，否则临近结束用强化离魂错") : skill("幻境将尽时强化离魂错，激活血宴"));
            step(id,"收尾",burn && check("确认已蓄焰"),ult("血宴入梦时"),ult("窗口内再按，强化焚天烬灭舞"));
            break;
          }
          case "nixia": {
            if (!prepared.has(id)) nitsa(id);
            if (relay) {
              const handoff = edges.find(e=>e.phase==="relay");
              if (handoff) reaction(handoff);
              const closer = handoff?.to || party.find(c=>c!==core && !prepared.has(c.id))?.id || party.find(c=>c!==core).id;
              if (handoff && !prepared.has(closer)) prep(closer);
              step(closer,"接力",check("队友轮流用已就绪的变轨或援护，累计消耗 3 层破绽"));
              step(id,"收尾",ult("破绽耗尽后回场，心渊的囚兽"));
            }
            break;
          }
          case "exe": {
            const shred = effect(id,"for 永远一起玩","数据穿透先减暗抗，持续 12 秒");
            step(id,"主攻",normal("连击攒帧，每 10 帧可导出 1 个残像"),
              shred && skill("数据穿透先减暗抗"),shred && normal("重新攒帧"),
              ult("失配拓扑消耗当前帧数"),normal("方程构建期间重新攒帧"),skill("冷却转好后再导出"));
            break;
          }
          case "zhenhong":
            step(id,"主攻",ult("斗志满后开沸血赤红"),normal("惊骇急袭攒清醒边缘"),skill("天降赤锋，变身内循环"),
              ult("将结束时连点赤红的处决"),ult("处决的龙炎收尾再换人"));
            break;
          case "xiaozhi":
            step(id,"主攻",ult("零和博弈开启金谷市场"),skill("看金谷 K 线点按结算，最多连按 3 次"),check("长按只按起手价格结算一次"));
            break;
          case "nanali":
            step(id,"主攻",ult("召出副手"),skill("嗷呜术开权柄"),
              normal(effect(id,"因为是家人","战斗中权柄延长到 15 秒，离场仍解除") ? "15 秒权柄内持续追击" : "权柄期间持续追击"),
              check("不开第二次 E，输出结束再换人"));
            break;
          case "kaesi": {
            const refill = effect(id,"伪原点","罪业清偿后罪状立即充满，可直接长按裁断","开终结后可直接打满额裁断");
            step(id,"主攻",skill("疑点锁定挂追缉许可"),ult("罪业清偿开恶名往复"),
              refill ? check("罪状已回满 1000") : normal("恶名往复期间攒满 1000 罪状"),
              hold("裁断打出第二段"),need("延滞") && check("等延滞解除再重挂"));
            break;
          }
          case "mingyin": {
            const ready = first && hasTier(id,3,/进入战斗时立即充满「弦能」/);
            if (ready) setup.set("明音凛 · 共鸣 3","首轮入战弦能已满，先建立形态");
            if (!prepared.has(id)) melody(id);
            step(id,"主攻",ult("音障爆鸣第一段"),ready ? check("入战 30 弦能已满") : normal("连打攒满 30 弦能"),
              skill("同调共振"),ult(effect(id,"耳机里的底噪声","同调共振后 15 秒内有暴伤加成，第二段终结留到共振后") ?
                "暴伤窗口接第二段" : "第二段亮起后及时收尾"),
              hasTier(id,6,/返还10点/) && check("同调共振返还 10 弦能"));
            break;
          }
          case "heiyu":
            step(id,"主攻",!prepared.has(id) && skill("葬羽冥挂印记"),normal("掠影命中积恶意"),ult("恳请众魂安息变身"),
              normal("祭火打完第 5 段"),skill("渡世死焰消耗恶意"),ult("万火归一退形"));
            break;
          case "anhunqu": nightmare(id); break;
          case "dafutier": blade(id); break;
          case "haiyue": dancer(id); step(id,"主攻",normal("华彩期间持续命中"),ult("众声轮唱")); break;
          case "lingke":
            if (!prepared.has(id)) { step(id,"主攻",normal("积谐频")); lingke(id,tuneTarget.id); }
            step(id,"主攻",skill("领域内依次呼唤队友，最多 3 次"),ult("合击打完再结束过载"));
            break;
          case "yiermu":
            if (!prepared.has(id)) signal(id);
            step(id,"接力",check("转后台让追忆协攻"),check("下一轮重新检查信号强度")); break;
          case "xun":
            step(id,"主攻",check("时计充满再进场"),ult("浮世来潮复现记录"),normal("时停内打太刀段势，期间不换人")); break;
          case "baizang": paper(id); step(id,"主攻",ult(effect(id,"敬此月色","判予秋延长至 16 秒") ? "判予秋开 16 秒领域" : "判予秋开领域"),normal("引爆言灵字，留意生命值")); break;
          case "hasuoer":
            step(id,"主攻",check("确认已积攒闪送之力"),ult("铁骑速递进紧急派送"),skill("轮转打击消耗闪送，结束前不换人")); break;
          case "fadiya":
            step(id,"主攻",skill("施加破灭体验"),check("看破灭阈值与生命余量"),ult("痛苦让位于狂喜"),
              normal("敌神者追击至多 5 段，期间不换人")); break;
          case "jiuyuan":
            step(id,"主攻",skill("情报猎手缔结玫约"),normal("补玫约子弹"),ult("终局清账统一清算")); break;
          case "ling":
            step(id,"主攻",!prepared.has(id) && skill("铭隙鉴刻"),ult("奇零除尽收尾")); break;
          case "bohe":
            step(id,"主攻",normal("满分收容术"),skill("超级连风爪"),ult("霹雳疾风斩覆盖聚拢目标"),
              effect(id,"特遣行动","极限反击命中后可刷新 E，每 3 秒至多一次") && check("成功反击刷新后再补 E")); break;
          case "yi":
            step(id,"主攻",ult("群犬吠形强化影刺"),skill("潜影追击挂影刺"),normal("打完潜影追击再换人")); break;
          case "yiluoyi":
            step(id,"主攻",skill("点按治疗增攻"),first && effect(id,"重复囚徒困境","开场有满额臆想") ?
              check("入战已有满额臆想") : normal("补足臆想"),ult("开象牙门梦境"),hold("按臆想蓄力，打白日梦或清明梦")); break;
          case "haniya":
            if (!prepared.has(id)) speaker(id);
            step(id,"主攻",normal("配合音箱积主角光环"),hold("普攻第一段长按蓄力魔法炮")); break;
          default: step(id,"主攻",check(analysis.output));
        }
      }
      finish(lead);
      if (get("ling")) effect("ling","探悉天职","铭隙鉴刻成功后额外获得 8 点终结能量");
      if (get("yi")) effect("yi","划定常规的决议","尾追延长至 12 秒，影刺优先追击同一目标");
      if (get("heiyu")) {
        effect("heiyu","叛逃者","万火归一可消耗全部恶意，退形后要重新积攒");
        if (["魂","相","暗"].includes(core.element))
          effect("heiyu","烂柯人","黑羽先命中目标，魂、相、暗减抗持续 25 秒");
      }
      return rows;
    }

    const first = cycle(true), repeat = cycle(false);
    if (get("anhunqu") && chain.some(e=>e.to==="anhunqu" && ["黯星","浊燃"].includes(e.rx) && !get(e.from).quick)) {
      if (chain.some(e=>e.method==="gift" || e.repeatMethod==="gift")) effect("anhunqu","早起出勤之咏","先用恶魔的礼物，5 秒内切回。每 5 秒至多触发一次，错过就正常攒环");
      else if (!get("anhunqu").investment.copiedSkill)
        effect("anhunqu","早起出勤之咏","未装备恶魔的礼物，本轮仍走普通援护","还要装备恶魔的礼物，才能在 5 秒内免攒环切回");
    }
    const link = chain.find(e=>e.method==="link");
    if (get("lingke") && (link || need("覆纹") || need("创生") || (lead==="canhong" && analysis.primary==="失谐"))) {
      if (link) effect("lingke","向全频段呼唤爱！","手选" + name(link.to) + "触发" + link.rx + "，不计额外援护");
      else if (!enabled("lingke","向全频段呼唤爱！")) {
        const possible = chain.find(e=>e.from==="lingke" || e.to==="lingke");
        const target = lead==="canhong" ? core : possible && get(possible.from==="lingke" ? possible.to : possible.from);
        if (target && ["咒","光"].includes(target.element))
          effect("lingke","向全频段呼唤爱！","","瞬息全频振手选" + target.name + "可直接开" + (target.element==="咒" ? "覆纹" : "创生"));
      }
    }
    const pairs = m => [...m].map(([label,note])=>({label,note}));
    return {first,repeat,windows,active:pairs(setup),hints:pairs(hints),required:analysis.requirements};
  }
  return {nodes,normalize,preview,choices,requirements,plan};
})();
