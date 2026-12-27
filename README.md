# 可可助手 · 角色资料与养成指南

Windows 桌面版：用户端采用联网安装器，管理端保持独立 EXE。GitHub 维护源码和配置；Gitee 专门发布签名版本清单、公共配置及安装下载内容，不镜像源码。每次启动必须在线确认程序版本，有新版则先更新；配置更新失败可使用完整本地配置。构建、发布和当前验收状态见 [desktop/RELEASE.md](desktop/RELEASE.md)。顶栏「保存」统一保存角色基础资料与推荐配置。桌面项目选择、旧数据迁移和维护说明见 [desktop/README.md](desktop/README.md)。

下面的静态页面启动方式用于开发与旧浏览器数据迁移，日常桌面使用无需运行 PowerShell 脚本。

本地图鉴适配《异环》1.6，收录 29 名角色、55 件弧盘、12 套空幕和 12 种驱动块形状。可搜索角色、展开技能查看逐级倍率、浏览觉醒与共鸣、查询配装与养成材料。各端的构建边界见 [SPLIT-NOTES.md](SPLIT-NOTES.md)。

## 用户端与管理端

默认打开的是用户端，适合查角色和做养成规划；维护者点击右上角“进入管理端”后，可使用原有的角色资料编辑、来源快照、审核状态和图鉴维护能力。用户端不会展示草稿、审核、编辑表单和原始快照入口。

## 打开页面

直接打开 [index.html](./index.html)，无需构建。共享外观与交互在 `styles.css`、`view.js`，业务入口在 `app.js`。配装共用的界面在 `role_build_view.js`。浏览器维护界面另加载 `editor.css`，该文件不进入桌面用户包。

[界面规范](DESIGN.md)记录导航、动效和辅助功能约定。[第一轮验证记录](docs/refactor-verification.md)包含配队、配装、账号切换及界面动效的检查。[第二轮验证记录](docs/refactor-round2.md)提供完整进程启动、首次配队、冷启动 OCR、连续操作和全工程代码规模的对照数据。

## 更新 Everness 资料

[Everness 中文站](https://everness.info/zh-Hans) 补充了 Exe、妮夏、绘莉，以及静候彩铃、虚线彼方、e8=Q#、花匣剧场等弧盘信息。绘莉的两项都市特技和部分参数尚不完整，已保留待核实标记。导入器用 [异环信息站](https://www.ntestation.com/) 校对 Exe 和妮夏的技能倍率及部分调弧小数，常规技能校对至 11 级，援护技至 10 级，以上等级保留 Everness 的精度。角色属性按照本地图鉴的等级规则计入已完成的突破。

使用 Python 3.10 或更新版本，按弧盘、角色的顺序运行。加 `--check` 可以只核对线上资料和本地成品，下载缓存存放在 `artifacts/everness/`。角色导入器还可用 `--offline` 读取缓存。

```powershell
python scripts/import_everness_arcs.py
python scripts/import_everness_characters.py
node scripts/check_everness.cjs
node scripts/smoke_check_app.js
node scripts/check_esper_cycles.js
node scripts/check_terminal_puzzle.cjs
```

角色与弧盘使用稳定的本地 ID。导入器遇到未知名称会要求先核对映射。新增角色还需核对环合强化、OCR 名称和装备盘面。手工维护的配置通过 `character_overrides.json` 单独保存。管理端发布前需核对各来源的授权，环世全鉴的许可只适用于其提供的资料。

## 更新环世全鉴角色来源数据

更新来源需要 PowerShell 7 和 Python 3.10+（仅使用标准库）。从项目目录运行：

```powershell
.\scripts\download_mysqil_sources.ps1
python .\scripts\import_mysqil_characters.py --offline
```

下载器会缓存角色页、相关武器/卡带页和图片；离线导入器从快照生成对应的角色 JSON 与 `other_characters.js`。如果要重新抓取已有来源，可在下载脚本后加 `-Refresh`，并在重新生成时去掉 `--offline`（仅在导入器可直连来源站的环境中使用）。

## 更新弧盘来源数据

在项目目录使用 PowerShell 7 和 Python 3.10+ 运行：

```powershell
.\scripts\download_mysqil_weapons.ps1 -Refresh
python .\scripts\import_mysqil_weapons.py
```

下载器按来源站弧盘目录校验 51 项清单，保存目录页、每件详情页和独立本地图标；导入器将等级成长曲线及 R1–R5 调弧效果生成到图鉴知识包。日常增量下载可省略 `-Refresh`。

## 更新空幕来源数据

在项目目录使用 PowerShell 7 和 Python 3.10+ 运行：

```powershell
.\scripts\download_mysqil_cassettes.ps1 -Refresh
python .\scripts\import_mysqil_cassettes.py
```

下载器按来源站空幕目录校验 12 套清单，保存目录页、每套详情页和金/紫/蓝三种品质图片；离线导入器从本地快照生成 `sky_curtains.json` 与 `sky_curtains.js`。日常增量下载可省略 `-Refresh`。

## 更新驱动块来源数据

在项目目录使用 PowerShell 7 和 Python 3.10+ 运行：

```powershell
.\scripts\download_mysqil_driver_blocks.ps1 -Refresh
python .\scripts\import_mysqil_driver_blocks.py
```

下载器核对 Mysqil 驱动块目录中的 12 种形状、36 个品质详情页及其引用图片，并保存驱动块机制说明页；离线导入器从本地快照生成 `driver_blocks.json` 与 `driver_blocks.js`，每种形状包含金/紫/蓝品质、+0 至 +20 主属性成长、11 种候选副词条和来源记录。日常增量下载可省略 `-Refresh`。

## 自动配队 2.0

「自动配队 2.0」是固定功能名。选择持有角色，可生成一队、两队或三队。每队四人，跨队不重人。按顺序锁定最多三位主C，助手只为未指定的位置自动选择。切回较少队伍时，后面的锁定会预留，点击名字可解除。持有角色、养成、队数和锁定保存在本机。

每套结果都有自动排轴，可切换首轮和后续循环。点角色「养成 → 觉醒配置」或结果中的「调整觉醒」，只勾选已点亮的效果。填总数只用于计算 3、6 共鸣。专用阵容需要满足所列条件，缺少时可以直接核对。

当前异环 1.6 资料库有 831 条记录，820 条启用。817 条无觉醒门槛，3 条有专门要求。13 位角色参与自动带队，24 位角色可在有对应攻略时手动指定。残虹和达芙蒂尔同队时默认由残虹带队，锁定达芙蒂尔后按她的破韧爆发打法配队。多队一起分配关键队友，优先考虑每队的环合起手、输出窗口和核心增益，配合相当时再看共鸣和专属弧盘。绘莉的 7 套预案保持停用。机制、维护过程、发布边界和测试见[自动配队说明](docs/team-mechanics.md)。

`data/knowledge/team_templates.json` 保留会火攻略站公开界面最初人工观察的 27 条记录和来源说明。其公开资料未显示复用许可，发布或再分发前需复核授权。维护记录与移除清单保存在 `team_overrides.json`，由管理端的 `scripts/build_team_templates_bundle.py` 合并生成 `team_templates.js`。内置规则 `team_mechanics.js` 与 `team_rotation.js` 由用户端编译器一起打包。

## 数据与来源

- 结构化角色知识：`data/knowledge/characters/<角色 ID>.json`
- 结构化弧盘图鉴：`data/knowledge/encyclopedia/arc_drives.json` 与 `arc_drives.js`
- 结构化空幕图鉴：`data/knowledge/encyclopedia/sky_curtains.json` 与 `sky_curtains.js`
- 结构化驱动块图鉴：`data/knowledge/encyclopedia/driver_blocks.json` 与 `driver_blocks.js`
- 原始页面快照与清单：`data/mysqil/`
- 空幕目录页、详情快照与清单：`data/mysqil/cassettes/`
- 驱动块目录页、36 个品质详情快照、机制说明与清单：`data/mysqil/driver-blocks/`
- 角色本地图片：`data/resources/characters/<角色 ID>/`
- 弧盘本地图标：`data/resources/encyclopedia/weapons/<弧盘 ID>/`
- 空幕品质图片：`data/resources/encyclopedia/cassettes/<套装 ID>/`
- 驱动块形状图和词条图标：`data/resources/encyclopedia/driver_blocks/site/`
- 来源及许可说明：[`data/mysqil/ATTRIBUTION.md`](./data/mysqil/ATTRIBUTION.md)

来源站 [Mysqil · 环世全鉴](https://wiki.mysqil.com/) 为社区维护的非官方资料，页面注明 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)，并署名 Matsuzaka Yuki。原始 HTML 快照保留在本地，结构化图鉴记录说明了来源和规范化整理；分享导入或改编的资料时应保留署名与许可链接、说明修改，并遵守非商业和相同方式共享条件。配队推荐不进入标准化角色数据。

## 本地管理资料保存与 GitHub 同步

用户日常可直接打开 `index.html` 使用用户端。维护资料时请运行：

```powershell
.\scripts\start_admin.ps1
```

需要 Windows PowerShell 与 Python 3.10+；服务默认使用固定的 `127.0.0.1:8765`，只监听本机，启动后会打开管理页面。固定端口可让此来源下的个人浏览器设置在管理端重启后继续保留；如果端口已被占用，可用 `.\scripts\start_admin.ps1 8766` 指定其他空闲端口。管理端的角色基础资料、推荐弧盘/卡带及词条优先级、驱动块摆放图、攻略阵容编辑会写入 `data/knowledge/` 或对应的本地资源目录。每次写文件前，旧文件会备份到 `%LOCALAPPDATA%\KekeAssistant\repo-write-backups\`。管理端不保存、也不同步用户持有角色、共鸣和其他个人偏好；这些仍保存在浏览器本地。

顶部「资料同步」可检查 GitHub、拉取更新，或提交并推送管理资料。程序只会将明确列出的知识数据与驱动块摆放图加入提交，不会把其他工作区修改或用户个人数据一起提交；不执行强制覆盖。请先在 GitHub Desktop 中为本地仓库配置私有仓库 `origin`，并使用本机 Git Credential Manager 登录。遇到冲突时，页面会保留本地提交，需用 GitHub Desktop 检查解决。

旧版直接打开 `file:///.../index.html` 时，浏览器保存的数据与本地管理服务属于不同来源，无法自动读取。请先在旧页面打开管理端，进入「资料同步」并点击「导出本浏览器维护数据」；再运行 `start_admin.ps1`，在新页面选择「导入旧浏览器备份」。导入会合并到项目文件，并保留旧浏览器数据及项目文件的本机备份；确认新页面资料正确后，再继续 GitHub 同步。JSON 备份文件也请妥善保管，因为其中包含你维护的公共攻略资料和图片。

进入管理端的「攻略阵容」，可以拖动角色生成四人阵容并保存；已有阵容支持搜索、编辑、复制、停用、删除、撤销和重复阵容对比。浏览器本地模式仍可临时编辑，但仅在本浏览器内有效；切换到上述本地管理端后，保存会写入项目并可跨电脑同步。

验证本地写回可运行 `node scripts/check_admin_migration_merge.js`、`python -B scripts/check_admin_server_storage.py` 与 `python -B scripts/check_admin_git_pull.py`，后者只创建临时本地 Git 仓库。HTTP 安全检查需先在一个终端启动 `python -B scripts/admin_server.py --no-browser`，再在另一个终端运行 `python -B scripts/check_admin_server_http.py --url http://127.0.0.1:8765`；检查不会提交或推送当前仓库。
## 反应体系 · 异能环合
管理端「反应体系」可浏览、搜索和按属性筛选全部 8 种环合及 20 条角色强化被动。用户端预览在所有管理端页面常驻；资料与配队使用同一份环合定义，属性组合表示可形成的反应，实际触发还需满足资料中的条件。

资料来源：[环世全鉴 · 异能环合](https://wiki.mysqil.com/esper-cycles)，作者 Matsuzaka Yuki，许可 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)。原始 HTML 保存在 data/mysqil/esper-cycles/raw/page.html，26 张正文图片及 SHA-256 校验清单保存在同目录 assets/ 和 roster.json。结构化资料及浏览器包位于 data/knowledge/esper_cycles.json 和 esper_cycles.js。本地版本调整展示与分类，保留来源文字、数值、角色强化条件与图片；派生资料按同一许可使用。

更新：运行 python scripts/import_mysqil_esper_cycles.py --refresh 下载并重建；无网络时运行不带参数的同一命令，从快照重建。导入器检查正文逐字覆盖、8 项清单、20 条被动和全部图片。运行 node scripts/check_esper_cycles.js 独立核对正文、全部数值、资源哈希和 JSON/JS 一致性。

## 终端驱动摆法
角色配装展示自动生成的金灰拼图，每块驱动有独立编号和型号。默认必须先满足所选空幕完整4件套的四种形状，再铺满可用槽位并尽量增加角色终端加成所需型号；它是形状参考，不依赖或假定玩家库存。24个已有终端与12套空幕的288种组合均可满足完整套装并铺满。真红搭配失落光芒时为4块Ⅲ型、2块Ⅱ型、1块Ⅳ型；未配置推荐空幕时不会编造套装状态。未提供槽位的角色不生成虚构摆法。
管理端角色页下方的「终端驱动摆法」可选择/拖入固定朝向的形状、点击槽位放置、选择已有块并点击空槽移动、移除、撤销、保留已摆块补满，以及恢复默认。可调整优先型号；点击「保存摆法」或顶部保存，使用现有角色保存流程写回。图片上传仍可作为额外参考。
摆法数据在角色recommended.terminal_puzzle中保存，包含版本、所选cassette_id、优先型号以及每块的id、shape_id、row、column；不会改动来源角色JSON。浏览器模式保存在本浏览器，本地管理服务模式写入角色覆盖资料并可同步；用户发行物只包含展示与计算，不包含拼图编辑器。
验证：node scripts/check_terminal_puzzle.cjs；python -B scripts/check_terminal_storage.py；node scripts/check_terminal_browser.cjs（需要Playwright及Chrome）。

空幕图鉴的「套装搭配」显示四种固定朝向驱动及数量，重复同形状不替代缺少的形状。12套形状和完整触发条件来自维护者提供的截图，补充清单位于data/knowledge/encyclopedia/cassette_set_requirements.json；原截图保存在data/mysqil/cassettes/maintainer-screenshots，来源站旧效果保留source_set_effects。重新导入空幕会合并补充清单，不丢失维护内容。管理员缺少形状时页面显示缺项，前端保存和本地服务都拒绝不完整4件套；切换推荐空幕或发现旧摆法无空幕身份时重算。

## 多方案计算与库存匹配接口
纯计算模块drive_layout_solver.js可在浏览器或Node复用，调用generateCandidates返回去重的形状数量组合；placementsFor枚举同一组合的坐标变体。终端绘图与管理编辑留在terminal_puzzle.js、terminal_editor.js。现有按型号重排在不同最优组合间循环，不增加界面板块。
支持库存数量硬约束、具体驱动UID、固定/排除实例、标准化属性权重或评分回调，并明确返回候选截断与预算耗尽状态。目前未接玩家仓库UI；接口、单位、排序和边界见docs/drive-layout-solver.md。运行node scripts/check_drive_layout_solver.cjs验证不同Ⅱ型库存、加权实例选择和多解。
