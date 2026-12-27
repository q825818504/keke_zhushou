# 可可助手 Windows 桌面版

正式发行改为联网安装器，构建与发布见 [RELEASE.md](RELEASE.md)。当前正式产物按版本保存在 `dist/windows/releases/`，Gitee 线上入口与最新验收记录见 [RELEASE.md](RELEASE.md) 和 [Gitee 发行页](https://gitee.com/Alime17/koko-assistant-update/releases)；管理端保持单 EXE。
它们显示独立 Windows 应用窗口，没有浏览器地址栏或浏览器标签页。界面采用现有资料与交互代码，在 WebView2 中呈现桌面侧栏和工具栏；不是全套 Windows 原生控件重写。

用户版默认打开自动配队。侧栏提供角色、弧盘、空幕、驱动块、角色配装、角色配装 PLUS、角色配装 Ultra、背包数据、背包管理和读取数据。原有 Ctrl+1 至 Ctrl+9 快捷键保持不变。用户发行资源不包含管理 DOM、图鉴写入接口、Git 模块、管理脚本或原始来源快照。

管理版维护外部项目工作副本。启动时优先打开上次选择的项目，首次启动查找相邻项目；没有找到时弹出文件夹选择窗口。左下角“切换项目资料库”可换电脑上的工作副本。管理数据保存与 Git 同步仍使用已有服务和本机凭据，不往 EXE 内置仓库令牌。

现有浏览器维护数据不会自动进入桌面版。未写入项目的旧数据请先在原页面导出，进入桌面管理版“资料同步”导入，确认后再同步。已写入项目的数据直接读取，构建用户版时包含这些资料。

本地用户设置存放在 LOCALAPPDATA/KekeAssistant/desktop-user；管理版使用 desktop-admin。退出应用后服务随之停止。正常用户端和管理端分别使用仅本机的 8767、8765 端口；没有监听局域网。

## 新手引导和使用说明

首次安装正式用户版后，点高亮区域或「下一步」逐页查看 40 页操作摘要，最后点击「已阅读完毕」进入助手。中途退出会保留阅读进度。首次阅读不能用 Esc、目录、连续按住回车或快捷键跳过。保存失败会保留在最后一页，可重试。确认成功后才会显示更新说明。

12 章覆盖侧栏的 11 个功能入口及更新与帮助。点编号查看 102 个操作项的具体按钮、预期结果和常见错误。点「跟着做」进入本章的操作演练，共 12 组 49 步。点「练一下」可以查看 7 道练习题及解析。详情、演练和练习按需打开，不增加强制翻页数。演练使用禁止交互和联网的示例界面，不修改背包、配装或代替用户确认风险提示。

再次使用时，从侧栏底部「使用说明」按章节回看、搜索按钮或输入问题，按 Enter 打开第一项。点「从头演示」可重看全程。回看时按 Esc 或点关闭即可回到原页面，原来的搜索和筛选状态会保留。

是否需要阅读按 Windows 用户记录在 `%LOCALAPPDATA%\KekeAssistant\user-guide.json`。已完成的用户重新启动或升级、从旧版升级的用户均免于强制阅读。安装后尚未确认的用户在升级后仍需完成引导。WebView 只保存续读位置，丢失书签时从头开始，不影响已经保存的确认。独立预览版可手动打开教程。

### 本机复测与离线手册

在项目根目录用 `.venv-ocr/Scripts/python.exe -B scripts/verify_guide.py` 生成预览和报告。对照版本默认读取 `dist/windows/releases/v1.18/program/KekeAssistantApp/_internal/public`，其他位置可用 `--control-dir` 指定。仅检查新界面时先运行 `.venv-ocr/Scripts/python.exe -B desktop/prepare_public.py`，再运行 `node scripts/check_user_guide_browser.cjs`、`node scripts/check_guide_examples.cjs` 和 `node scripts/check_guide_workflows.cjs`。安装、升级和确认状态可单独运行 `.venv-ocr/Scripts/python.exe -B desktop/check_user_guide.py` 检查。

同一套 100 题分别在原版和当前版本的独立浏览器会话中运行。每题检查顺序阅读、显式确认、重开、回看、答案要点和高亮位置。支持搜索的版本还会用关键词和完整问题分别打开至多前三项。自动化不能度量真人理解程度。题库用于开发回归，不随桌面用户版发布。

输出位于 `artifacts/user-guide/`。离线包 `Keke-Guide-Preview.zip` 解压后打开 `preview.html` 体验首次引导，打开 `manual.html` 可搜索、打印或跳到具体示例。仅离线文件支持按链接定位示例。测试报告 `report.html` 与原始记录 `control.json`、`optimized.json` 单独保存在包外。已有两组完整结果时可用 `--reuse-sessions` 重做其他检查，报告生成器将校验题库、会话脚本和教程资源的哈希。

## 重建

Windows 电脑需要 Python 3.10+、Node.js（仅构建用户 JavaScript）和 Edge WebView2 Runtime。成品 EXE 内置 Python，运行成品无需安装 Python 或 Node.js。当前电脑已经有 WebView2。

    py -3 -m venv .venv-desktop
    .venv-desktop\Scripts\python.exe -m pip install -r desktop/requirements.txt
    npm.cmd --prefix desktop ci
    .venv-desktop\Scripts\python.exe desktop/build.py all

只重建用户版或管理版，将 all 改为 user 或 admin。生成的 dist、build、虚拟环境和 node_modules 不提交 Git。依赖清单和构建脚本保留在私有仓库。

V1.6 本地测试运行 `.venv-ocr/Scripts/python.exe scripts/build_v16_test.py --revision 4`，输出 `dist/windows/test-v1.6-r4/KekeAssistant.exe`；构建并校验成功后仅保留最新测试包。正式发行另用 `desktop/build_release.py` 和 `desktop/release_publish.py`。

角色配装 PLUS 保留 DLL 快照与原生装备操作。v1.6 新增的标准「角色配装」从图鉴列出角色（排除塔吉多），单独选择可选 UID 账号和已保存的 DLL 快照 / OCR 历史读取时间，沿用毕业配装求解与评分规则，只用所选快照计算，并按账号、快照及角色在本机保存方案。其游戏配装从方案生成预览后，通过 OCR 角色识别、游戏内筛选、逐件拖放和画面复核逐步执行；每次输入前检查异环仍在前台，并支持停止后续输入。真实游戏内执行需在用户自己的游戏和显示环境中验收。

## 角色配装 Ultra

在 PLUS 下方打开「角色配装 Ultra」，从已读取的角色中选择一位。首次使用时主、副属性均为空。在「优先级自定义」中点选 P1 至 P5，P5 权重最高，「—」表示未启用。点击「保存优先级」后生效。「清空」也需要点击保存才会写入文件，保存前可以撤销。

标准版、PLUS 和 Ultra 共用评分规则。空幕主属性满分 60 分，P0 至 P5 的主属性权重依次为 25%、40%、55%、70%、85%、100%。未启用的有效主属性按 P0 计。

副属性得分由基础分和命中奖励组成。只看前四个副属性槽，同种属性只计一次，缺失或无效的词条不加分。金色驱动每条有效副属性得 6.25 分，每命中一条已启用属性最多再得 18.75 分。金色空幕副属性对应为 2.5 分和 7.5 分。紫色和蓝色装备的各项得分再分别乘 0.8 和 0.6。

副属性的 P1 至 P5 取数值 1 至 5。命中 k 条时，奖励 = 每条奖励上限 × k × 命中优先级之和 ÷ 该装备可出现的已启用副属性中最高 k 项的优先级之和。未命中只得基础分。

例如配置 P5、P4、P4、P3，金色驱动有四条有效副属性并命中前三条，得 25 + 18.75 × 3 × 13 ÷ 13 = 81.25 分。新增一个 P1，若没命中则维持 81.25 分，若命中第四条则得 25 + 18.75 × 4 × 14 ÷ 16 = 90.625 分。若只启用一种属性且命中，另外三条均有效，金色驱动得 43.75 分，金色空幕副属性得 17.5 分。

主、副属性各保存至少一项后，角色卡、当前装备、自动搜索和已保存方案均使用这套优先级评分。修改后需要重新计算才能生成新搭配。Ultra 沿用图鉴推荐空幕的套装限制和角色终端规则，与 PLUS 共用装备保护锁和每个角色的装备方案。保存优先级不会替换装备方案，点击「保存该角色方案」才会替换。标准版和 PLUS 继续按图鉴评分。

配置按游戏 UID 存入启动程序旁的 `Ultra/<UID>.json`，文件内按角色编号区分。正常升级只替换 `app/<版本号>` 下的程序，新版会读取原配置。更换安装目录或迁移单文件版时，请一并复制 `Ultra` 文件夹。删除账号会删除该 UID 的配置，卸载前如需保留，请先备份。

## 第一版边界

旧版预览程序优先只读管理端所选的本机资料库。新的正式目录版每次启动按 Gitee 签名清单进行程序门禁和公共配置更新，并保留个人设置；配置网络失败可使用缓存或内置资料。源码开发界面与旧预览模式仍保留用于维护。小程序后续适配。

顶栏「保存」保存当前角色所有可编辑资料：基础字段、推荐弧盘、卡带、主/副属性及1–5优先级；基础与推荐在同一文件事务中更新。摆放图选择/移除即时写入，保存会等待尚在进行的写入。攻略阵容页面顶栏保存与「保存阵容」共用表单校验和重复确认。养成计算目标、搜索和筛选不是维护资料，不发布给其他用户。

图鉴资料的来源与 CC BY-NC-SA 4.0 许可在用户包 ABOUT.txt 中保留。对外发行仍须按项目记录核对图像与攻略的许可。

## 背包数据与读取数据

背包数据显示库存统计、已保存的原生快照或OCR批次、详情、纠错和删除。读取数据提供DLL原生读取、截图导入、鼠标全量、NEW增量与手柄全量，并按方式切换采集内容。角色配装单设入口，分为计算配装方案与游戏配装；游戏装备操作复用背包内已保存的DLL原生快照构建意图，并在执行前核对游戏状态。

构建用户版需要Python3.12及`desktop/requirements-ocr.txt`，运行`scripts/prepare_vision_models.py`恢复固定OCR权重；权重不提交Git。原生组件使用固定清单验证的本地资源包，通过`scripts/prepare_native_components.py`准备，第三方Core/DLL不提交源码仓库。构建命令：

    .venv-ocr/Scripts/python.exe desktop/build.py user --dist-dir dist/windows/final

详见[数据来源](../docs/account-data-sources.md)、[OCR接入](../docs/ocr-integration.md)与[功能计划](../docs/plans/inventory-data-collection.md)。源码同步不包含EXE、真实截图或玩家数据。

V1.6 修订 1 引入独立截图路径队列、增量计数、后台检查点以及运行中轻量进度响应。测试包保留策略现以修订 3 为准。

V1.6 修订 2：使用 `scripts/build_v16_test.py --revision 2` 构建到 `dist/windows/test-v1.6-r2/`。新增末页稳定锚点、每格盘面复检/两轮缺块补装，以及 OCR 百分点单位转换与属性图鉴检查；旧扫描数据通过只读视图校验，原始截图和批次不改写。

V1.6 修订 3：PLUS 按账号保存角色装备保护锁；普通游戏配装使用保存的装备快照展示方案。构建命令 `scripts/build_v16_test.py --revision 3`；构建及审计成功后清理仅包含测试 EXE 的旧测试目录，只保留最新测试包，不影响正式版和账号数据。
