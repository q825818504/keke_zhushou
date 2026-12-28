# 联网安装与更新

GitHub：`https://github.com/q825818504/keke_zhushou.git`，维护完整源码、知识 JSON、图片与发行记录。

Gitee：`https://gitee.com/Alime17/koko-assistant-update.git`，只维护 `README.md`、`channels/*.json`、`metadata/**/*.json` 和许可说明。安装器、程序分块、公共配置分块和运行库分块使用发行附件。不能把主仓库镜像或源码目录上传到 Gitee。

## 使用规则

- 用户运行 `KokoAssistantSetup-v1.0-<hash>.exe` 联网安装，无需 Python、Node 或原版计算器。安装到 `%LOCALAPPDATA%/Programs/KekeAssistant`，建立开始菜单入口。
- 每次启动先验证 Gitee 程序清单的 Ed25519 签名。网络或验证失败只显示重试/退出，不打开主界面。有新版时必须先完成更新。
- 程序门禁通过后检查公共配置。配置下载或验证失败，使用完整缓存或安装包内置配置，并在主界面提示。
- 程序安装到独立版本目录，完整校验后原子切换入口。更新不改动 `%LOCALAPPDATA%/KekeAssistant` 中的个人设置、背包、截图或账号标签。
- 缺少 WebView2/VC++ x64 时从同一签名清单指定的 Gitee 附件下载微软安装文件；VC++ 安装可能需要 Windows 权限提示。游戏插件部署仍由用户在读取页面主动选择。
- 程序版本始于 1.0，成功正式发行后下一候选版本增加次版本号，如 1.1、1.2。配置使用独立 r1/r2；相同内容不重复发布。

## 构建与发布

在维护工作副本中安装 `desktop/requirements.txt` 以及现有 OCR 构建依赖，执行：

每次程序发行先创建 `desktop/releases/v<候选版本>.md`（例如 `v1.1.md`）。构建与发布均拒绝缺失升级说明的程序包；说明会写入签名版本清单和 Gitee 发行页。配置独立发行不需要增加程序版本。

```powershell
.venv-ocr/Scripts/python.exe desktop/check_update.py
.venv-ocr/Scripts/python.exe desktop/build_release.py
.venv-ocr/Scripts/python.exe desktop/build.py admin --dist-dir dist/windows/admin
```

完整发行产物位于 `dist/windows/releases/v<版本>`，文件清单为 `release-artifacts.json`。首次构建会下载官方 WebView2 引导安装器及 VC++ x64 安装文件，验证微软 Authenticode 签名后分块。每块最大 90 MiB，适应 Gitee 每个附件 100 MB 限制。相同哈希的内容可复用已核验附件。

维护者已授权后续发布沿用以下配额处理方式。正式发布时若附件空间不足，按附件从旧到新的顺序，先校验并备份，再移除两个在用通道及待发版本均不引用的旧附件。压缩包分块整体处理，空间够用即停止，无需逐次确认。保留发行记录、标签和仍被引用的共享资源。仅打包或测试时不清理远端附件。本地发布工具将归档保存在维护机 `dist/windows/releases/archived-attachments/`。云端临时运行环境不执行删除。

打开 `dist/windows/admin/KekeAssistantAdmin.exe`，选择本项目资料库。在“资料同步”中配置具有指定 Gitee 仓库发布权限的个人访问令牌。输入框内容不会写入日志、Git 或用户安装包；发布令牌和 Ed25519 私钥使用维护电脑当前 Windows 用户的 DPAPI 加密保存。

首版及后续程序发行使用：

```powershell
.venv-ocr/Scripts/python.exe desktop/release_publish.py dist/windows/releases/v1.0
```

日常改配置后使用管理端“同步并发布公共配置”：先同步维护资料到 GitHub，然后导出白名单 JSON/引用图片，再发布到 Gitee。导出不执行远端 JavaScript，不包含玩家快照或截图。仅源码/配置树在 GitHub；发行包包含正常运行必需的已编译程序和界面资源，Gitee 不提供开发源码树、管理工具或发布凭据。

发布顺序：上传附件 → 不携带令牌匿名下载并核验全部哈希 → 提交签名 latest 清单 → 匿名核验清单 → 更新本地 `desktop/release-state.json`。成功后应将该发行记录同步 GitHub；中断重试不会提前消耗正式版本号。

`desktop/update-trust.json` 是公开验证密钥，可提交 GitHub。私钥不在源码目录，切勿重生成已有发行身份。换维护电脑需要安全恢复同一个发布私钥；现阶段尚无密钥导入/备份 UI，原维护电脑的 DPAPI 文件不能直接跨电脑使用。

## 当前验收状态（2026-10-11）

已通过17项更新/发布故障路径测试和令牌保存界面测试；最终管理端EXE与正式用户端界面验收均通过。v1.0安装器约15 MiB，首批下载产物约444 MiB。

Gitee首版v1.0已上线，9个下载附件全部经过不携带令牌的完整下载和SHA256校验。当前配置r2；已真实验证匿名签名清单、配置/815图片加载，以及正式打包用户端通过在线门禁并正常显示功能。仓库只包含README、channels与metadata JSON；发行附件包含安装器、程序、公共配置、微软运行库。

当前可分发联网安装器为 `dist/windows/final/KokoAssistantSetup-v1.1.exe`；线上下载入口：[Gitee发行版](https://gitee.com/Alime17/koko-assistant-update/releases)。管理端仍为 `dist/windows/admin/KekeAssistantAdmin.exe`。

程序未配置Windows代码签名；清单签名保证更新来源，不能替代Windows发行证书。

## v1.1 修复与兼容范围

安装向导先选择专用安装目录，点击开始才下载；最后选择桌面快捷方式和运行。启动器、更新器、卸载器支持该目录，卸载保留用户数据。安装盘要求至少2 GB可用空间。Win10/11 x64，推荐 Win10 22H2；没有32位或ARM原生发行包。WebView2和VC++运行库缺失时准备对应微软运行组件；旧VC++安装记录不能代替实际必需DLL检查。

启动检查使用独立进程，主WebView2/HTTP/OCR进程不创建Tk窗口。根因回归准确复现 `Tcl_AsyncDelete: async handler deleted by the wrong thread`，避免Tk解释器被后台线程回收导致硬崩溃。

侧边底部“诊断日志”可查询近7日Windows确认的助手、原生Core及HTGame崩溃、近期功能错误，并导出诊断ZIP。滚动日志每份2 MiB、最多保留5份；硬异常日志另存。位置：`%LOCALAPPDATA%/KekeAssistant/logs`。导出只允许日志和系统摘要，不包含背包JSON/截图/发布凭据；常见令牌、用户名路径和UID脱敏。普通退出不冒充游戏崩溃；系统记录不可用或没有记录也不能证明没有发生故障。

本机实际系统为Win10 22H2（19045）。已真实验证五类原生数据读取、冻结包OCR/原生Core、WebView2全部页面、安装向导交互以及51项回归。Win11仍需另一台机器实际验收。

微软运行环境说明：[WebView2 分发](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)、[VC++ 运行库](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist)。

2026-10-11：v1.1及公共配置r3正式上线；9个发行附件完成匿名完整下载和哈希核对。程序升级说明已写入Gitee发行页和签名版本清单。配置内容与r2一致、附件复用。

正式v1.1冻结包已通过线上门禁/公共配置、全部页面、OCR、Core及真实游戏五类原生读取API验收；诊断接口返回日志。测试数据位于项目build隔离目录，不覆盖用户背包。

本机原安装v1.0入口已真实触发强制升级并切换到app/1.1；原有3份背包/视觉目录文件逐一哈希比对未变。原安装已更新到v1.1。Win11、另一台干净电脑完整安装和下一次自定义目录升级仍需跨机验收；自定义目录逻辑已通过回归测试。

## v1.2 说明与清理约定

每次完整发行需同时提供 `desktop/releases/v<版本>.md` 维护备案和 `desktop/releases/user/v<版本>.md` 用户说明。后者随用户端打包、写入 Gitee 发行页与签名清单；前者只在 GitHub 维护。升级后第一次成功打开界面展示用户说明，确认后保存在本机 `release-seen.json`，侧栏“更新内容”可重新查看。

程序仍先完整解压、校验、原子切换 active-version，再由新版界面成功加载触发旧目录清理。只清理已识别安装内 app 的版本目录，跳过符号链接/junction 和未知文件夹；被占用时记录日志，下次启动重试。成功配置更新清理旧 r<revision>-<hash> 缓存及 ZIP，不改玩家数据。启动器和已有快捷方式的图标随新版刷新。

2026-10-11：v1.2/公共配置r4正式上线。57项回归及3项浏览器交互检查通过；冻结程序GUI/OCR/Core和管理端烟测通过。本机Win10实际从1.1自动升级到1.2，成功清理app/1.0、app/1.1及旧配置缓存，原有3份玩家文件哈希保持一致，升级说明首次等待确认。final 仅保留 v1.2 联网安装器。Win11仍待跨机实际验证。

## v1.3 安装空间与阵容

发行 `app_package` 新增 `expanded_size`，等于程序 ZIP 中文件解压字节总数。安装器按压缩包 + 解压文件 + 96MiB余量检查目标卷；已有版本占用已包含在磁盘当前可用量中，不提前删除旧版。缺失运行库另计系统卷及 TEMP 预算，同卷合并。旧清单缺少此字段时显示保守估算；UI 选择安装位置后实时刷新余量，不足时禁用按钮，实际下载前再次检查。

用户端只筛选启用、成员完整且均已持有的维护阵容；不存在本地组合枚举或部分阵容兜底。仍使用持有、主C锁定、养成排序及两队互斥，不改变管理端阵容维护功能。角色列表不再显示适配阵容数量。

2026-10-14：Gitee附件达到1GB后，用户授权删除v1.0/v1.1的旧程序分段及安装器。8份本地备份逐一匹配SHA256后删除远端附件，释放417373942字节；v1.2、全部配置及共享运行库保留。旧附件下载索引同步清理，旧发行包附件链接失效，历史维护记录继续保留。

v1.3/配置r7正式发布，9份下载匿名校验通过。64项回归、2项模型脚本、3项浏览器脚本、冻结用户端GUI/OCR/Core和管理端烟测通过。本机Win10从1.2自动升级至1.3，程序与旧配置清理正常，原有3份玩家文件哈希一致，更新说明已载入。正式程序约359MiB，已有运行库时安装预留约645MiB。最终安装器：dist/windows/final/KokoAssistantSetup-v1.3.exe。Win11仍待实际跨机验证。

### v1.3 更新记录补充

启动自动提示只显示本次版本；左下角入口按版本查看完整用户历史，打包 `release-history.json`，无需联网读取历史。自动已读键为版本和内部revision，手动关闭历史不更改自动已读。

同版本补充执行 `desktop/build_release.py --patch`，保留对外版本及公共配置编号/哈希，增加内部app_revision。签名程序清单、release-info及安装记录含revision；启动检查拒绝旧修订回退。同版本补丁要求配置保持一致；若需配置变更，先独立发布配置。原1.3代码不识别revision，需重新运行联网安装器一次；升级后的客户端可检查后续同版本补丁。

2026-10-14补充版已发布：1.3/revision1、配置r7。41项回归及浏览器/冻结包检查通过，本机显式同版本安装完成，原有3份玩家数据文件哈希保持一致。

### 云端说明维护

用户更新说明从 Gitee main 分支的 `notes/index.json` 和 `notes/v<版本>.md` 获取，每次启动刷新，失败保留本地缓存或内置说明。直接在线编辑 Markdown 即可，不需要重新打包或签名。当前版本自动提示及历史选择均读取缓存。说明只作为文本显示，不执行 HTML 或脚本；程序与配置仍验证签名。发布仅初始化缺失说明，不覆盖已有云端编辑。本次维护保持 v1.3，使用内部 revision2，不加入用户说明。


## v1.4 正式发行（2026-10-15）

双队先完整收集启用维护阵容并交叉配对，合法且八人无重复后按较弱队结构、整体结构、已填养成与维护顺序排序，最后保留三组。界面联合切换两队并区分无解原因；单队保持原规则。角色池重绘恢复滚动与控件焦点；角色图鉴新增命座分区，完整显示觉醒/共鸣。

18项联合模型场景和独立全枚举对照、单队回归、浏览器交互/900与1366宽度、冻结用户端GUI/OCR/Core通过。选择性同步源码的全部用户端声明与正式包一致。用户授权清理旧1.3-r1的4个程序附件，释放217471722字节；当前1.3-r2、1.2、全部配置与共享运行库保留。本次9个下载匿名校验通过，线上1.4/revision0和配置r11、云端五版说明已验证。本机Win10实际1.3自动升级到1.4成功，3份玩家文件哈希保持，app仅保留1.4；Win11仍待跨机验证。final仅保留KokoAssistantSetup-v1.4.exe。

## v1.5 正式发行（2026-10-18）

角色配装PLUS支持库存计算、保存方案、预览后装配/拆卸与状态核对；新增启动首次DLL风险提示及默认关闭的会话开关、UID整账号数据删除和备注管理，背包控件对齐。手柄采集解除32张OCR队列阻塞、使用低压缩无损PNG并移除重复倒计时。

正式版本1.5/revision0、配置r16；9份发行附件匿名完整下载和哈希验证通过。旧共享运行库链接404已重新上传恢复。使用现有签名身份，无玩家数据迁移或清理。当前联网安装器为dist/windows/final/KokoAssistantSetup-v1.5.exe，Gitee发行页及GitHub测试/正式源码均已同步。详细边界和验证见releases/v1.5.md。
## v1.5 修订 1：全量扫描修正

修复批次记录占用导致采集中断，减少 OCR 重复识别和文字切片放大；精细识别回退保留。模型在倒计时前加载，采集期间单路 OCR、采集后双路处理。扫描起点明确选中并确认第一格、移开鼠标，保留原有逐件路线及手柄时长。导航修正尚未完成真实游戏复测，详见 releases/v1.5.md。


## v1.6 正式发行（2026-10-19）

新增支持已保存 DLL/OCR 数据的独立角色配装、游戏内逐步装配与缺块复检；优化大批量鼠标/手柄采集、末页定位和百分比单位校验。PLUS 新增按 UID 保存的角色装备保护锁、角色卡红锁和当前 UID 全部解锁；普通游戏配装仅展示保存方案。

Gitee 正式 1.6/revision0、配置 r17 已上线，所有发行下载经匿名完整下载和哈希核验。正式冻结 GUI/OCR/Core、更新机制和功能回归通过。当前安装器：dist/windows/final/KokoAssistantSetup-v1.6.exe。重复候选装备选择问题暂缓，真实游戏全部场景与 Win11 未完整验收。

## v1.7 补充修订 r2（2026-11-02）

扩展原生环境诊断日志，记录组件文件校验、实际游戏路径和进程、宿主/采集模块加载、命名管道枚举与匹配、Core 握手以及分类快照读取阶段和耗时。诊断包不采集背包快照、截图或发布凭据，也不会自动上传。

Gitee 正式 V1.7/revision2、配置 r18 已发布；安装器：`dist/windows/releases/v1.7-r2/KokoAssistantSetup-v1.7-01023d4f01fe.exe`。程序包 SHA256：`3aea6e643b773c326df263b95daac934dc7b8005bf64ecf2af6768c26140580a`。所有附件完成匿名完整下载和哈希验证，签名最新清单已核验。

为满足 Gitee 附件配额，按用户授权清理 V1.6 的旧程序/安装器附件及已不被签名清单引用的早期 V1.7 r0 文件；V1.6 发行记录、公共配置、共享运行库和当前 V1.7 r1/r2 文件保留。


## v1.8 正式发行（2026-11-07）

Gitee 1.8/revision0、公共配置 r21 已发布，发行附件匿名下载哈希及签名清单核验通过。适配曳尔沐真实角色采集、装备原始快照转换与盘面坐标。用户授权清理旧 1.7 r1 的三份程序分块和安装器，保留 1.7 r2、公共配置及共享运行库。源码同步 GitHub。本地正式安装入口为 dist/windows/final/KokoAssistantSetup-v1.8.exe。

## v1.10 正式发行（2026-12-19）

已发布 Windows x64 版 1.10，修订 0，公共配置 r25。新增妮夏、绘莉，补全 Exe 的角色资料，更新弧盘、环合强化与配装推荐。详见 [1.10 用户更新说明](releases/user/v1.10.md)。

本版起使用新的发行签名和独立的 `channels/v2/` 通道。1.9 与更早的用户需关闭助手，手动运行一次[新版安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.10/KokoAssistantSetup-v1.10-c36565051df8.exe)，选择原安装目录。原通道继续提供 1.9 与 r24。两端不共享更新缓存或版本记录，个人设置、背包和方案保留。

- 安装器 SHA-256 为 `c36565051df8fd32c62cbe7e7166f49a14f94fbd46244fdcde55bde824c97d40`。
- 程序及配置的分块和安装器均已通过匿名下载核验。已用隔离用户目录启动正式包，在线验证两条通道的签名，确认 1.10 成功加载 r25 和 899 张图片。

## v1.11 正式发行（2026-12-19）

Windows x64 用户端 1.11，修订 0，公共配置 r26。自动配队 2.0 按技能、环合触发顺序和前后台配合筛选方案。新增 38 套可用阵容，修订 220 套，当前启用 796 套。详见 [1.11 用户更新说明](releases/user/v1.11.md)。

1.10 用户重启应用后可自动升级。1.9 及更早版本请关闭助手，运行[联网安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.11/KokoAssistantSetup-v1.11-ff847d9d5bef.exe)并选择原安装目录。旧通道保留 1.9 和 r24。程序内置完整阵容，既有用户若暂时无法刷新配置会沿用缓存，恢复联网后重启即可再次检查。

- 安装器 SHA-256 为 `ff847d9d5bef97d1b67ab36d998a42e9546ece156e52499b2dad198ecc1b67b6`。
- 程序包 SHA-256 为 `63ec15cc4c047fe6834b34bdc242e47a9bae398d7e4f3b95882c83ac25acc60f`。完整配置包 SHA-256 为 `518d5a2aaf953185e926bac31f834938c8a55a597527d032a0874228a0e51a82`。
- 10 个下载附件均通过匿名下载校验。隔离环境中验证了 1.10 更新发现、下载安装、切换到 1.11、r25 增量更新到 r26、复用 899 张图片和新版界面启动。未改动正式安装、系统快捷方式或玩家数据。

## v1.13 正式发行（2026-12-20）

Windows x64 用户端 1.13，修订 0，公共配置 r28。详见 [1.13 用户更新说明](releases/user/v1.13.md)。

修复《异环》1.6 下的原生读取适配并恢复角色配装 PLUS 自动装配。内置 1.6 适配宿主 `d3d12.dll`（v11）与 1.6 适配 Core 0.4.8（`nte-core.exe`）。四个带签名插件、签名文件与 `game_static.sqlite3` 保持官方原样；207 个组件文件哈希一致。原生读取仍只经 NTE Core RPC。

- 安装器：`KokoAssistantSetup-v1.13-1a709ea6ea87.exe`，SHA-256 `1a709ea6ea8713d884a5f1a47e51db397e24300728680429fcd8b64279fc661d`（18,609,128 字节）。
- 程序包 SHA-256：`c8d6288e7fe6f998fdf93218b89929bda176745a4425e5bae9260e2801710d12`（217,070,586 字节）。
- 完整配置包 SHA-256：`518d5a2aaf953185e926bac31f834938c8a55a597527d032a0874228a0e51a82`（r28，与 r27 内容一致）。
- 全部发行下载已通过匿名完整下载与 SHA-256 校验，签名最新清单已匿名核验为 1.13/revision 0、配置 r28。
- 验证：`check_compat_16.py` 离线校验通过；相关 Python 回归、知识库与浏览器检查通过；冻结包 `--native-self-test` 通过（207 文件、Core 0.4.8、协议 1），`--vision-self-test` 通过（3 模型、12 模板）。实机《异环》1.6 由用户确认五类数据可读取、自动装配恢复正常。
- 未达成：完整五类原生采集仍需数分钟，尚未达到一分钟以内。

## v1.15 正式发行（2026-12-22）

Windows x64 用户端 1.15，修订 0，公共配置 r30。详见 [1.15 用户更新说明](releases/user/v1.15.md)。

恢复《异环》1.6 原生读取的自动 UID 识别。1.6 适配宿主 `d3d12.dll` 在 `GetWorld` 成功后沿 `PlayerController -> PlayerState` 偏移链读取当前登录 UID，并约每 2.5 秒向 `HTGame.exe` 同目录刷新 `keke_uid.txt`（UID、PID、FILETIME）；用户端只读取该本地记录并校验格式、当前游戏 PID 与 15 秒新鲜度。旧外部 UID 探针、`KekeNativeReader.dll` 及旧原生分解测试链路已移除，打包审计拒绝旧 UID 模块和库进入用户端。五类数据、风险模式、组件检测/部署/移除、角色配装 PLUS 自动装配、OCR 与安装更新均保留。1.6 适配宿主 SHA-256：`658cd9a4f80b6c94f3578c893142ff58c3cba5604046aa626aeeadb59a22b8ff`；Core 0.4.8 `nte-core.exe` SHA-256：`f0c8520ab00213997816813a49e8144658b765ada60156c75f90b0cd7df7972a`；207 个组件文件校验一致，四个带签名插件、签名文件与静态数据库保持原样。

- 安装器：`KokoAssistantSetup-v1.15-29c60c9e2881.exe`，SHA-256 `29c60c9e288124f50256ba5a558d0cbb9ac73f11d31feb0d1136394bb00136a0`（18,623,743 字节）。
- 程序包 SHA-256：`778039b4ea81bb1c0c63e73105928b453614afd6735f76ef1af0740d89ce9caf`（217,095,165 字节）。
- 完整配置包 SHA-256：`518d5a2aaf953185e926bac31f834938c8a55a597527d032a0874228a0e51a82`（r30，与 r29 内容一致，配置附件复用）。
- v1.15 发行页新增 5 个附件（4 个程序分块 + 安装器）；全部 10 个下载项经匿名完整下载与 SHA-256 校验，签名最新清单匿名核验为 1.15/revision 0、配置 r30。
- 配额清理：删除不再被线上清单引用的 v1.13 5 个旧程序附件，共 235,679,714 字节；清理前逐项匿名下载核对并归档至 `dist/windows/releases/archived-v1.13/`。保留 v1.9 旧通道、v1.11 配置、v1.12 运行库与资源、v1.14 当前版本及 v1.15 新附件；发布后 Gitee 附件总量 813,158,343 字节。
- 验证：`check_compat_16.py` 通过（207 个组件文件）；`check_uid_record` 5、`check_account_profiles` 8、`check_account_sources` 12、`check_inventory_sync` 23、`check_build_plans` 13、`check_native_equipment` 26、`check_native_assembly` 21、`check_saved_data_delete` 4、`check_vision` 21、`check_update` 29、`check_update_network` 27、`check_release_history` 3、`check_signing_boundary` 7、`check_cloud_notes` 4、`check_game_directory` 12 项通过；冻结包 `--native-self-test`（207 文件、Core 0.4.8、协议 1）、`--vision-self-test`（3 模型、12 模板）与 `--smoke-report` 全部通过。实机《异环》1.6 由用户确认五类数据与自动 UID 正常，`keke_uid.txt` 与本机账号资料和原生快照 UID 一致。
- 未改动本机正在运行的正式客户端、安装目录或玩家数据；完整五类原生采集仍需数分钟，属于既有性能限制。

## v1.16 正式发行（2026-12-22）

Windows x64 用户端 1.16（程序修订 0）与公共配置 r31 同步发布。「自动配队 2.0」新增三队推荐，阵容库启用 817 条阵容。「角色配装 Ultra」支持按账号和角色手动保存主、副属性优先级。标准版、PLUS 和 Ultra 共用副属性基础分和命中奖励。

- [下载 1.16 安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.16/KokoAssistantSetup-v1.16-65c74708475c.exe)，SHA-256 为 `65c74708475c9f75011d77abcc49977d0513a93e0958d2e57cbb5b26be86abf3`。
- Gitee 新增 7 个附件，10 个下载项全部通过匿名下载和哈希校验。1.9 旧通道保持不变。1.14 安装器已校验归档并下架，旧链接失效。
- 已验证正式包启动、原生组件与 OCR。隔离环境从 1.15 / r30 在线升级至 1.16 / r31，保留测试账号和 Ultra 配置，并复用图片缓存。未连接实际游戏测试。
- [用户更新说明](releases/user/v1.16.md)和[完整产物校验值、归档及测试记录](releases/v1.16.md)。

## v1.17 正式发行（2026-12-22）

Windows x64 用户端 1.17，程序修订 0，公共配置 r32。新增游戏启动兼容性检查，修复复用插件后升级无法移除旧宿主、诊断包丢失近期日志的问题。原生二进制组件和配置内容与 1.16 相同。

- [下载 1.17 安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.17/KokoAssistantSetup-v1.17-4abaf3dd8774.exe)，SHA-256 为 `4abaf3dd8774e01f11d71c66b4b4b0fd245911e1908e49e1a9adda48a605bb3f`。
- 10 项下载通过匿名校验，v2 程序和配置签名已核实，旧通道 1.9 / r24 保持不变。1.16 / r31 到 1.17 / r32 的隔离在线升级、账号与 Ultra 设置保留、图片缓存复用及正式程序自检均已通过。
- [用户更新说明](releases/user/v1.17.md)和[正式产物、配额归档及验证记录](releases/v1.17.md)。

## v1.18 正式发行（2026-12-22）

Windows x64 用户端 1.18，程序修订 0，公共配置 r33。侧栏底部新增「使用说明」。首次安装需要依次看完 31 步操作演示并点击「已阅读完毕」。升级用户可按需回看，已确认的用户重新打开或更新时无需重复阅读。

- [下载 1.18 联网安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.18/KokoAssistantSetup-v1.18-5740bbaed579.exe)，SHA-256 为 `5740bbaed579b0fbc4c8b601dd7f2c868061d453f64a9828d7202f39f0d4c84e`。
- 已匿名核验全部 10 项下载、v2 程序和配置签名以及云端更新说明。旧通道仍为 1.9 / r24。
- 已验证首次安装、未读完续读、确认失败重试和手动回看。1.17 更新器已在隔离目录联网升级至 1.18，保留测试账号、Ultra 设置和图片缓存，升级后免于强制阅读。
- [用户更新说明](releases/user/v1.18.md)和[正式产物、归档及验证记录](releases/v1.18.md)。

## v1.19 正式发行（2026-12-27）

Windows x64 用户端 1.19，程序修订 0，公共配置 r34。侧栏「使用说明」新增问题搜索、分步演练和答题解析，扩展至 12 章 40 页。已完成引导的用户直接升级。

- [下载 1.19 联网安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.19/KokoAssistantSetup-v1.19-18674fa308e4.exe)，SHA-256 为 `18674fa308e48232d7e4910990988695a30ba2bc3e2161e2cdf20ba6732869da`。
- 已核验 10 项匿名下载、v2 程序和配置签名、云端说明与正式程序。旧通道仍为 1.9 / r24。已归档并移除停用的 1.15 安装器和 1.16 程序分块。
- 使用 1.18 更新器在隔离目录联网升级至 1.19，保留测试账号、Ultra 设置和已读记录，复用图片缓存。未完成旧教程的用户从新版第 1 页开始，新版内支持续读。
- [用户更新说明](releases/user/v1.19.md)和[正式产物、归档及验证记录](releases/v1.19.md)。

## v1.20 正式发行（2026-12-27）

Windows x64 用户端 1.20，程序修订 0，公共配置 r35。优化启动、首次配队、截图识别与背包操作，改进切换反馈与小窗口引导。已完成首次引导的用户无需重读。

- [下载 1.20 联网安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.20/KokoAssistantSetup-v1.20-1a26a85b503f.exe)，SHA-256 为 `1a26a85b503ffa4229af25f631ce9bad484f1f15226a5abcada845dd3f58d7a2`。
- 十项匿名下载、签名清单、云端说明和正式程序自检通过。旧通道仍为 1.9 / r24。按配额规则归档并移除停用的 1.16 安装器及 1.17 程序分块。
- 已验证在独立目录从 1.19 / r34 在线升级，保留测试账号、Ultra 配置和已读记录，复用图片缓存。
- [用户更新说明](releases/user/v1.20.md)和[完整校验值、归档及测试记录](releases/v1.20.md)。

## v1.21 正式发行（2026-12-27）

Windows x64 用户端 1.21，程序修订 0，配置 r36。「自动配队 2.0」支持逐队首轮与后续循环、实际觉醒选择和三套有指定门槛的打法。

- [下载 1.21 联网安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.21/KokoAssistantSetup-v1.21-191a347fac60.exe)，SHA-256 为 `191a347fac60f938e9c12e66e5cffb2f9c71b8e8c0272839b07c9ebeec762485`。
- [管理端 1.3](https://github.com/q825818504/keke-manage/releases/tag/admin-v1.3) 支持配置觉醒门槛、预览排轴并修复页面资源加载。更新管理程序后，请保存修改，在「资料同步」拉取最新工作副本并重启。
- 十项匿名下载、签名清单和正式程序自检通过。已验证在隔离目录由 1.20 / r35 在线升级。旧通道仍为 1.9 / r24。按规则归档并移除已停用的 1.17 安装器与 1.18 程序分块。
- [用户更新说明](releases/user/v1.21.md)及[校验值和测试记录](releases/v1.21.md)。

## v1.22 正式发行（2026-12-28）

Windows x64 用户端 1.22，程序修订 0，配置 r37。原「诊断日志 → 导出诊断包」统一汇总助手、游戏崩溃与电脑环境摘要，用户确认后仅保存到本机。

- [下载 1.22 联网安装器](https://gitee.com/Alime17/koko-assistant-update/releases/download/v1.22/KokoAssistantSetup-v1.22-65a6b2271c6d.exe)，SHA-256 为 `65a6b2271c6da59cf6f8def6c5cbbab1fb470f378b325b76baeaa3606548fc6f`。
- 已验证从 1.21 / r36 在线升级及导出。旧通道保留 1.9 / r24。
- [用户更新说明](releases/user/v1.22.md)及[校验值和测试记录](releases/v1.22.md)。
