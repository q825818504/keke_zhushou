// One concrete novice question per run. Source of truth: shipped controls and
// domain rules, not the tutorial. Keep this list identical for both builds.
// Columns: the question, a lookup phrase, the relevant UI control, and the
// concepts a short answer has to cover (alternative phrasings separated by |).
const tasks = [];
function group(chapter, rows) {
  for (const [question, query, target, ...facts] of rows) {
    tasks.push({ id: tasks.length + 1, chapter, question, query, target, facts });
  }
}

group('自动配队', [
  ['没开游戏能不能先组队？','配队','[data-user-route="team"]', /配队|组队/, /不必|无需|直接用|不用|不需要/],
  ['想试全部角色，怎么一键勾选？','全部纳入','[data-user-team-roster-action="all"]', /全部纳入/, /所有|全部角色|全图鉴|全选/],
  ['只想用自己有的人，选错怎样重来？','清空角色池','[data-user-team-roster-action="clear"]', /清空角色池/, /头像|点选|重新选/],
  ['共鸣和专属弧盘信息填在哪儿？','共鸣','[data-user-team-resonance]', /养成/, /共鸣/, /专属弧盘/],
  ['主C是什么，怎样指定两队的主力？','锁定主C','[data-user-team-pin]', /主C/, /主力|主要输出/, /顺序|先锁|依次/],
  ['少配一队后还有人被占用，怎么放出来？','预留','[data-user-team-unpin]', /预留/, /解除|取消锁定|解锁/],
  ['配三队需要几个人？可以共用队友吗？','三队','[data-user-team-count="3"]', /三队|3队/, /12人|12名|十二/, /不重复|不重人|不能重复|不能共用/],
  ['点生成没有结果，要怎么修？','没有阵容','[data-user-team-generate],.user-team-result-empty', /缺|无解|没有完整|冲突|匹配不到/, /补|解除|减少/],
  ['怎么看每套方案的出招顺序和保命方式？','输出窗口','.user-team-reason-grid', /起手|启动/, /输出/, /生存|保命/],
  ['为什么多队只给几组？怎么查总数？','配对统计','.user-team-counts', /配对统计/, /交换|互换|顺序|去重/, /组合|分队/]
]);
group('角色', [
  ['不知道名字，能按属性找人吗？','搜索角色','#userCharacterSearch', /搜|输入/, /属性|定位/],
  ['两边的人物没显示全，如何切换？','头像','#userCharacterRail,[data-user-carousel]', /头像/, /滑|拖|箭头/],
  ['在哪查角色定位和推荐装备？','概览','[data-user-tab="overview"],.user-overview-grid', /概览/, /定位/, /推荐/],
  ['想比较不同等级技能倍率，先点什么？','倍率','[data-user-skill-level]', /技能/, /展开/, /等级/, /倍率|参数/],
  ['命座和共鸣有什么关系？','命座','[data-user-tab="constellation"],.user-constellation-section', /命座/, /觉醒/, /共鸣/],
  ['角色页的配装等于我已有的装备吗？','推荐配装','[data-user-tab="build"],.user-build-large', /推荐|参考/, /背包|持有|库存/],
  ['驱动摆法里的编号代表什么？','摆法','.terminal-puzzle-reference', /编号|D01/, /形状/, /型号|图例/],
  ['只想升两项技能，材料表算的是还差多少吗？','材料','[data-user-skill-target]', /技能/, /目标/, /合计|总量|累计|总需求|总数/, /背包|库存|扣除/]
]);
group('弧盘', [
  ['不知道弧盘名能靠效果搜吗？','搜索弧盘','#userArcDriveSearch', /搜|输入/, /类型/, /效果/],
  ['我只有四十级弧盘，怎样查基础数值？','等级属性','[data-user-arc-level]', /等级/, /基础属性|基础数值|属性成长/],
  ['R1 到 R5 切换会改变什么？','调弧','[data-user-arc-rank]', /R1/, /R5/, /调弧|被动/]
]);
group('空幕', [
  ['空幕品质按钮会过滤我的背包吗？','品质图片','[data-user-sky-quality]', /品质/, /图像|图片|外观/, /背包|筛选|库存|只切换/],
  ['少一种形状能不能用别的重复驱动凑套？','四件套','.cassette-required-grid', /四种|4种/, /重复/, /不能|不替代|不能补|无法/],
  ['哪里看两件和四件的触发条件以及获取途径？','获取途径','.user-sky-effects', /两件|2件/, /四件|4件/, /条件/, /获取/]
]);
group('驱动块', [
  ['怎么只看某个型号、查形状？','型号','[data-user-driver-model]', /型号|Ⅱ型/, /筛|搜索/, /形状/],
  ['切品质以后怎样估算强化结果？','强化','[data-user-driver-level]', /品质/, /强化|滑杆/, /主属性/],
  ['副属性池里的每一项都会有吗？','随机副属性','.user-library-detail .user-affix-chip-list', /随机|可能|候选/, /副属性|副词条/, /实际|未必|不一定|不保证|不会全部/]
]);
group('读取数据', [
  ['不想用 DLL，怎么开始第一张截图？','截图识别','#visionMode', /截图识别|OCR/, /不用|不需要|无需|不必/, /风险模式|DLL/],
  ['截图账号填的是哪个号码？','UID','#visionUid', /UID/, /8.{0,3}20/, /游戏|截图所属/],
  ['图片太大了，单张和整批各能有多大？','图片太大','#visionFiles,#visionFolder', /16M/i, /64M/i, /分批|拆分/],
  ['只截背包格子就够吗？怎么选文件夹？','文件夹','#visionFolder', /详情|右侧|词条/, /文件夹/, /开始识别|扫描/],
  ['鼠标全量是填账号总数还是筛选后的件数？','全量','#visionCount', /筛选/, /2000/, /鼠标|全量/],
  ['NEW 增量要填数量吗，零张是坏了吗？','NEW','#visionMode,#visionCount', /NEW/i, /不填|无需填|不用填|免填/, /零张|0张|没有新增|未发现新增|无新增/],
  ['手柄扫描需要什么，多久切回去？','手柄','#visionMode,#visionCount', /手柄/, /驱动/, /3秒|三秒/],
  ['想停截图但保留后续识别，按什么？','F8','[data-vision="stop-capture"]', /F8/i, /继续识别|仍会识别|接着识别/, /停止全部/],
  ['怎么在结果里核对误识别的原图和文字？','原图','.inventory-metadata', /原图|图片/, /原文/, /诊断/],
  ['重试能把没拍到的装备也补回来吗？','重试','[data-vision="retry"]', /重试/, /没拍|没截|未采|漏拍|漏扫|漏截|未截/, /重扫|重新扫|再扫/],
  ['在哪重新打开上一次扫描结果？','历史扫描','[data-vision="history"],[data-vision="load"]', /历史/, /时间|批次/, /账号/],
  ['如何导出这次扫描和查找截图目录？','导出识别批次','[data-vision="export"],[data-vision="open-folder"]', /导出/, /批次/, /截图文件夹|图片目录/],
  ['点我已了解就开了风险模式吗？','风险模式','#nativeRiskMode,.inventory-native-head', /我已了解/, /勾选|开关|手动开启/, /本次|重启/],
  ['检测不到安装路径或检测到多个目录怎么办？','游戏目录','#readGameDirectory,[data-directory="choose"]', /HTGame\.exe/i, /浏览|粘贴/, /多份|多个|多条|几份/],
  ['提示缺少运行库，去哪里检查？','运行库','[data-native="check"],#gameDirectoryCheck', /检测环境/, /VC\+\+|运行库/, /x64|64位/i],
  ['第一次部署前和部署后游戏要怎么开？','部署组件','[data-native="deploy"]', /退出游戏|关闭游戏|完全退出/, /部署/, /原启动器|原游戏启动器/],
  ['登录以后读哪些数据、如何关联角色资料？','读取所有数据','[data-native="start"]', /读取所有数据/, /UID/, /装备/, /角色/, /材料/, /队伍/, /环境/],
  ['读了很久想取消，会覆盖已有记录吗？','取消读取','[data-native="cancel"],[data-native-progress]', /取消读取/, /保留|不覆盖/, /进度|分钟|耗时/],
  ['只成功四类，哪一类出错、旧记录还在吗？','失败原因','#nativeReadFailures', /失败原因/, /旧|上次|原有/, /保留|不会覆盖/],
  ['部署后游戏闪退，关风险模式会自动清理吗？','闪退','[data-native="remove"]', /闪退/, /退出游戏|关闭游戏|完全退出/, /移除/, /不会|无需|不需要/]
]);
group('背包数据', [
  ['有两个账号，怎样备注小号？','保存备注','#inventoryAccountNote,[data-account-action="save-note"]', /UID/, /备注/, /保存/],
  ['旧资料绑定时这个 UID 已占用，确认会合并吗？','绑定冲突','[data-account-action="bind"],#inventoryAccountUID', /绑定|改绑/, /未绑定/, /不合并|不会合并/],
  ['导入了新截图，自动选择仍是旧数据怎么办？','自动选择','#inventorySource', /优先/, /原生|DLL/, /时间|批次/],
  ['点查看此账号和读取新数据有什么区别？','查看此账号','[data-inventory="load"],[data-inventory="read"]', /查看此账号/, /读取新数据/, /自动选择|已保存|已有/],
  ['已装备的数量是横线，等于零吗？','已装备','[data-inventory-filter="equipped"]', /已装备/, /未知|不确定|没读到/, /零|0/],
  ['找一个物品记录，有多页怎么翻？','搜索字段','#inventorySearch,.inventory-pagination', /搜/, /50/, /翻页|下一页/],
  ['想核对角色以外的材料和队伍怎么查？','其他同步数据','.inventory-other-data', /其他同步数据/, /队伍/, /材料|物品/],
  ['OCR 写错了等级，怎么修且不破坏格式？','保存修正','[data-inventory-editor],[data-inventory="correct"]', /JSON/i, /保存修正/, /原图|诊断/],
  ['导出账号数据会得到什么文件，可以直接恢复吗？','导出账号数据','[data-inventory="export"]', /导出/, /JSON/i, /恢复|导入|备份/],
  ['误点删除选中数据，有几次确认，能撤回吗？','删除选中数据','[data-inventory="delete"]', /删除选中数据/, /再次|第二次|再点|二次|两次/, /切换|取消/],
  ['删 UID 会连别的账号也删掉吗？','删除 UID','[data-account-action="delete-account"]', /删除UID|删掉UID/, /截图/, /Ultra/i, /其他账号|仅该账号|该账号/, /无法撤销|不可撤销/]
]);
group('背包管理', [
  ['怎样选另一个账号和扫描记录并刷新？','刷新背包','#bmAccount,#bmSource,[data-bm-action="refresh"]', /账号|UID/, /来源|记录|读取数据/, /刷新/],
  ['只想看驱动块，能搜套装或形状吗？','驱动形状','[data-bm-kind="drive"],#bmSearch', /驱动块/, /搜/, /形状|套装/],
  ['状态和品质都勾了，是任选还是一起满足？','筛选与批量选择','[data-filter="quality"],[data-filter="state"]', /同组/, /任一|任选/, /不同组|跨组/, /同时/],
  ['怎么找同时有暴击率和暴击伤害的装备？','双暴','[data-filter="subs"],[data-filter="counts"]', /暴击率/, /暴击伤害/, /2|两/, /数量|命中/],
  ['命中数不选和选 0 分别表示什么？','命中数','[data-filter="counts"]', /未选|不选|留空/, /至少/, /0/, /没命中|没有命中|未命中|都不含|均不含/],
  ['应用筛选、选择符合项和重置有什么区别？','应用筛选','[data-apply],[data-select]', /应用筛选/, /选择符合项/, /替换/, /重置/],
  ['怎么加选、取消一件和全选筛选结果？','多选','[data-bm-card],[data-bm-action="select-visible"]', /Ctrl/i, /多选|加选/, /全选/, /清空|取消/],
  ['为什么锁定和弃置都是灰的？','按钮灰色','[data-bm-action="lock"]', /原生/, /完整|全量/, /风险模式/, /OCR|截图/],
  ['已锁定和未锁定的混在一起会全部解锁吗？','解锁','[data-bm-action="lock"]', /全都|全部|全选|全是|全已/, /解锁/, /混选|混合|有一件|部分|混在/],
  ['弃置后会自己分解吗，选错了如何止损？','分解','[data-bm-action="discard"],.bm-confirm-dialog', /弃置/, /停止|取消/, /手动/, /旧|之前|以前|历史/]
]);
group('角色配装', [
  ['没拿到想养的角色，可以用截图先试配吗？','试算','[data-account-select],.rb-roster,[data-source-select]', /OCR|截图/, /图鉴/, /未持有|没抽到|没有这个角色|未拥有|没拿到/],
  ['同一个账号，为什么上次保存的方案不见了？','读取时间','[data-source-select]', /读取时间|批次/, /账号/, /独立|分别|同一|原来/],
  ['怎样避免借走别人的装备？归属不明怎么算？','归属未知','[data-build-exclude]', /其他角色|别人/, /未知|不明/, /仍|也会/],
  ['缺推荐空幕或者缺一种驱动时，去哪找？','缺少驱动','[data-build-calculate],.rb-action-notice', /推荐空幕/, /形状/, /缺|没有/, /背包|重新读取|补/],
  ['能停止计算吗？达到上限等于最佳吗？','停止计算','[data-build-stop],.rb-plan-context', /停止计算/, /上限|限制/, /最优|最高分/],
  ['总分怎么换算成毕业率和等级？','毕业率','.rb-build-metrics,.rb-scoring-help', /200/, /毕业率/, /ACE/, /95/],
  ['驱动大小和空槽会影响分数吗？','评分规则','.rb-scoring-help,.rb-board-section', /占格|格数/, /空槽|空格/, /0|零/],
  ['保存会马上换游戏装备吗？','保存该角色方案','[data-build-save]', /保存/, /不会|不改|不动/, /游戏/],
  ['进游戏配装后找不到没保存的角色怎么办？','已保存方案','[data-role-build-tab="game"],.rb-roster', /已保存/, /计算配装|回计算|重新计算/, /角色/],
  ['游戏里名字和图鉴不一致，哪里填实际名字？','游戏内角色名','[data-role-alias]', /角色名|游戏内名称/, /识别|不同|不一致|匹配|别名/],
  ['确认自动装配后要切到哪个页面，如何打断？','逐步装配','[data-build-execute],[data-build-cancel]', /3秒|三秒/, /角色详情/, /停止后续输入/],
  ['如何只删除一个已存方案？能找回吗？','删除方案','[data-build-delete],[data-delete-accept]', /删除/, /方案/, /无法撤销|不可撤销|不能撤销/, /确认/]
]);
group('角色配装 PLUS', [
  ['为什么只有截图却看不到持有角色？','原生快照','.rb-account,.rb-toolbar', /DLL/, /UID/, /截图|OCR/, /持有/],
  ['刷新本机快照和读取游戏数据差在哪？','刷新本机快照','[data-role-refresh],[data-go-read]', /刷新本机快照/, /读取游戏数据/, /重载|本机|本地/, /风险模式/],
  ['主力装备不外借，该点哪把锁？','保护锁','[data-role-lock]', /锁/, /其他角色/, /计算/, /当前|现有/],
  ['解锁全部影响哪个账号？会改游戏内的锁吗？','解锁全部','[data-role-unlock-all]', /解锁全部/, /当前/, /UID|账号/, /游戏|背包管理/],
  ['如何分辨当前装备和算出来的方案？','结果预览','.rb-plan-context,.rb-detail-heading', /当前|快照/, /计算结果|结果预览|方案预览/, /保存/],
  ['只想卸掉这一人的空幕和驱动怎么操作？','拆卸','[data-build-unequip]', /拆卸/, /本角色|该角色|这名角色/, /空幕/, /驱动/],
  ['装配预览过期怎么办？它能用几分钟？','预览过期','.rb-operation-preview', /2分钟|两分钟|120秒/, /过期|失效/, /重新|再预览/],
  ['批量提交后能强停吗，结果没回来呢？','重新查询状态','[data-build-status],.rb-operation-status', /批量/, /无法中断|不能中断|不能停|无法停止/, /重新查询|查询状态/]
]);
group('角色配装 Ultra', [
  ['Ultra 第一次没有分数该先干嘛？','优先级自定义','[data-role-build-tab="priorities"],.rb-priority-bar', /主/, /副/, /各/, /至少|一项/, /保存/],
  ['P5 和横线是什么意思？','P5','.rb-priority-row', /P5/, /最高/, /未启用|不用|没开/],
  ['只选一种副属性命中了就能拿满分吗？','命中奖励','.rb-priority-rule,.rb-scoring-help,.rb-priority-row', /基础分/, /奖励/, /命中/, /一条|一种|重复/],
  ['清空之后还能撤销吗？','撤销修改','[data-clear-priorities],[data-undo-priorities]', /清空/, /保存/, /撤销/],
  ['为什么调了优先级，之前的搭配没变？','去计算配装','[data-save-priorities],[data-priority-calculate]', /保存优先级/, /重新计算|重算|重新搜索/, /方案/],
  ['保存 Ultra 会替换 PLUS 的什么？','共用方案','[data-build-save],.rb-shared-plan-note', /PLUS/i, /共用|共享/, /锁/, /替换|覆盖/]
]);
group('更新与帮助', [
  ['快捷键 8 和 9 各自开哪个页面？','快捷键','.desktop-sidebar-foot', /Ctrl/i, /8/, /9/, /背包数据/, /读取数据/],
  ['在哪切换以前版本的更新记录？','更新内容','#releaseNotesButton,.release-history-control', /更新内容/, /版本/, /切换|下拉|选择/],
  ['更新下载断了怎么办，重装选哪个目录？','更新失败','#releaseNotesButton,.desktop-sidebar-foot', /重试/, /安装目录|原目录/, /网络|联网/],
  ['程序闪退后怎么找和导出日志？','诊断日志','#diagnosticsButton,[data-action="export"]', /诊断日志/, /刷新/, /导出诊断包/],
  ['导出的诊断包会含我的背包截图吗？','诊断包','#diagnosticsButton,[data-action="export"]', /诊断包/, /不含|不包含|不会包含/, /背包/, /截图/],
  ['以后要重看说明，怎么返回原来的页面？','使用说明','#userGuideButton', /使用说明/, /回看|重看|演示/, /关闭|Esc/i]
]);
if (tasks.length !== 100) throw Error('Expected one task per novice');
module.exports = tasks;
