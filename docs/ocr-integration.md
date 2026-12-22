# 可可助手 OCR 与视觉扫描接入范围

日期：2026-10-08。用户确认：只接识别与扫描，暂不接单件评分；后续版本已恢复自动游戏账号 UID 识别。

## 背包管理锁定/弃置的 OCR 参考（2026-10-21）

NTE Drive Calculator 的上游视觉代码已有鼠标装备状态同步路线：[状态图标检测](https://github.com/hxwd94666/NTE-Drive-Calculator/blob/0e7a6b4e8e61d7a288e520bbc192a411d68c2fb1/src/integrations/vision/equipment_state_detection.py) 先用右侧锁定/弃置按钮区域的 OpenCV 灰度与 HSV 亮度比例判断当前状态；[鼠标状态同步](https://github.com/hxwd94666/NTE-Drive-Calculator/blob/0e7a6b4e8e61d7a288e520bbc192a411d68c2fb1/src/integrations/vision/mouse_state_sync.py) 按扫描网格坐标重新选中目标装备，再用右侧详情面板图像与原扫描截图比对身份；只在身份及当前状态均匹配时点击；锁定切到弃置时识别并确认游戏弹窗；最后重新采图确认目标状态。这里的状态检测是图像分类/颜色阈值，不是文字 OCR。

计算器的鼠标 `MouseEquipmentStateSync` 和手柄状态切换代码可作为后续 OCR 操作参考，但目前没有接入可可助手的「背包管理」按钮。OCR 装备只有扫描批次内的实例身份，不能映射为 DLL 装备 UID；OCR 操作必须沿用扫描顺序、截图身份复核和状态复核，不能把 scan-local ID 传给原生 setter。本轮仅接入 DLL 原生锁定/弃置，没有向游戏发送 OCR 输入。

## 已核实的公开实现

调查基准为 NTE-Drive-Calculator 提交 0e7a6b4e8e61d7a288e520bbc192a411d68c2fb1。本轮逐项检查29个核心Python文件，可解析且无缺失；来源哈希与导入依赖记录在规划目录的artifacts/ocr-source-audit.json。语法核验不代表模型推理、扫描或实机测试已通过。

| 模块 | 纳入的能力 | 上游入口 | 接入顺序 |
|---|---|---|---|
| 共享识别 | 中文OCR、文本框位置/置信度、图片预处理、CPU及可选加速后端 | src/scanner/ocr_engine.py；src/integrations/ocr_model_resources.py | 第一批 |
| 装备解析 | 驱动/卡带分类、套装、等级、词条、数值与百分比；图形模板识别形状/品质 | src/scanner/parser.py、shape_recognizer.py；src/integrations/vision/screenshot_parser.py、equipment_classifier.py | 第一批 |
| 离线解析 | 单图/多图/文件夹输入、重复截图过滤、失败记录、手工修正及重试 | src/scanner/batch_processor.py；src/features/scanning/file_workflow.py；src/integrations/vision/duplicate_filter.py | 第一批 |
| 鼠标全量扫描 | 前台游戏窗口定位、网格校准、逐项点击截图、滚动反馈、进度/取消、采集与解析流水线 | src/integrations/vision/mouse_inventory_scan.py及mouse_scan_*；src/services/streaming_scan_service.py | 第二批，快速扫描替代主路径 |
| NEW增量扫描 | NEW标签模板识别、逐项截图与增量候选 | src/scanner/drone_scanner.py | 第三批 |
| 手柄全量扫描 | 虚拟手柄遍历库存、页面视觉反馈、截图与共享解析 | src/scanner/gamepad_controller.py | 第三批，鼠标之外的选项 |
| 辅助视觉识别 | 锁定/弃置图标状态、角色名称、界面文字目标与提示区域 | src/integrations/vision/equipment_state_detection.py；src/features/drive_assembly/role_recognition.py、assembly_ocr.py | 第四批，只提取识别能力 |

形状、颜色、NEW与锁定状态中部分使用OpenCV模板/颜色检测，不属于文字OCR，但共同构成视觉扫描，不应遗漏。角色名称识别也不等于完整角色养成采集。

不接入单件评分/角色适配评分。自动装配、自动锁定和弃置动作不属于本次识别与扫描范围；只保留其可复用识别部分。输入用于遍历装备和截图，不执行上述装备管理动作。

## 可独立运行的条件

视觉链路源码公开，通常无需私有nte-core.exe/DLL；但源码存在不等于可直接复制UI运行。

- OCR使用RapidOCR，资源为PP-OCRv4检测/识别模型及移动方向分类模型，共约16.2MB；模型需要独立获取、校验并随可可助手准备，不引用计算器安装目录。
- 形状识别需要12种基础形状截图模板；NEW增量另需new_tag模板。当前研究public-source是文本材料，不能当作含模型和图片模板的运行包。
- 名称、套装、形状和词条目录原代码可能读取game_static.sqlite3；适配到可可助手已有公开资料与自有目录，避免把原版数据库作为隐藏必需依赖。
- 共用图像栈为NumPy、OpenCV、Pillow；窗口采集和输入另需mss及键鼠组件。手柄路径使用vgamepad并需虚拟手柄驱动，不应让它阻断鼠标扫描使用。
- 上游Qt线程/对话框改接现有桌面后台任务与Web界面。OCR按需加载，避免拖慢可可助手启动；取消后释放输入和后台工作。
- 复用代码保留来源和实际许可证，模型、模板和第三方依赖记录各自来源；本轮未复制上游实现到用户发行代码，也未分发模型/驱动。

## 入库与完整性

1. 账号暂按用户手动选择的本机标签保存，沿用现有多标签隔离。
2. 视觉记录保留来源、截图/扫描批次、字段置信度与原文，未知字段保留未知。OCR看不到真实游戏装备UID；属性指纹也不能区分两件完全同属性装备。
3. 视觉实例身份限定在扫描批次内，与原生装备UID分开。不能按属性指纹将不同实物合并；重复截图与重复实物须区别处理。
4. 视觉结果先保存为待核对批次，不直接覆盖原生全集。全量仅在预期数量、采集覆盖、解析成功数和无取消等证据一致时标注完成；失败和部分结果保留旧库存。
5. 增量不宣称全集，也不直接与原生UID库存去重合并；缺乏真实身份时先展示增量候选，避免累加同一装备。
6. 卡带词条若仅识别到名称，数值保持未知；目录推算值如后续用于计算须另标“推算”，不能伪装为OCR实际读数。装备归属、隐藏属性和角色养成不从界面未显示内容补造。

## 分批验收

第一批：模型独立准备及哈希校验；同图重复识别稳定；驱动/卡带/百分比/小数/形状/状态解析；保存原图证据和失败原因；低置信度可修正；完全同属性双件不丢失。

第二批：实际游戏窗口校准；多分辨率与缩放；错误窗口/前台丢失停止输入；点击后等待详情稳定；首尾页、滚动、重复页和空格反馈；取消与超时；完整性失败不覆盖库存。先验证鼠标路线，再验证性能。

第三批：NEW扫描仅新增候选；虚拟手柄按需准备；两种扫描共享解析契约、进度、失败记录和批次保存。

第四批：提取角色名称与界面目标识别，提供锁定/弃置状态观测。不会因此启用自动改装备或单件评分。

最终验收：无需安装原版计算器、无需其Core/DLL/静态库目录，在可可助手独立发行物中完成截图解析和鼠标扫描。OCR不是全账号同步：材料、队伍、环境和完整角色信息不能因为“扫描完成”被标记已获取。

## 当前交付状态（2026-10-08更新）

已接入用户侧栏“识别与扫描”：离线多图/文件夹、鼠标全量、NEW增量、手柄全量，以及共享装备/形状解析、角色名与图标状态候选。原图、OCR文本/框/置信度、错误和推算值可查看；结果分页50条，支持独立账号历史、修正、失败重试和JSON导出。单件评分及自动装备管理未接入。

复用了37个公开模块并改写包命名空间，另以可可助手资源/目录/日志适配替代上游路径。12种形状的基础/品质模板、NEW标签、3个校验模型及静态名称目录已准备。静态目录为安装包公开静态表的最小导出（12套装及角色/形状定义），发行后不再读取原版目录或SQLite。模型来自rapidocr-onnxruntime==1.4.4，所有模板来自固定GitHub提交；来源及哈希随包保留。没有私有Core/DLL。

Windows构建环境使用Python3.12；requirements-ocr.txt记录依赖，scripts/prepare_vision_models.py独立准备/校验模型。运行和打包无需再安装原版计算器。手柄入口仍要求系统已有虚拟手柄驱动；包内组件不是系统驱动安装完成的证明。

验证结果：8项本地任务/HTTP/权限/主属性测试、27项上游鼠标扫描回归、11项原库存回归通过；Chrome验证四种模式入口、上传、图片证据、修正、导出和账户隔离。真实CPU模型在合成驱动/卡带图片上读出攻击力48、暴击率2.4%、暴击伤害4.8%、防御力25及娜娜莉；12种形状模板全部正确匹配。

这些验证不代表真实游戏全量扫描已成功。真实截图确认H_2驱动、强化等级0、主属性攻击力8/生命值112及四项副属性；扫描遇到管理员游戏/普通进程输入不匹配，已增加操作前权限检查。经用户批准提升测试权限，前三件连续点击/截图/OCR通过，三件副属性各异；1431件翻页全量、NEW与手柄仍需实机验收；尚不把视觉批次替换原生库存。用户原预览版和正式入口保留，新包位于dist/windows/vision-preview/KekeAssistant.exe。

## 使用方式

在新版用户EXE选择“识别与扫描”。离线选择截图或截图文件夹；每批最多64MB、单图16MB，请将大量截图分批导入。在线扫描先选择手动账号标签和方式，全量填当前筛选列表数量，开始后3秒内切回异环装备背包。F8停止；鼠标模式支持角落停止。前台不是HTGame或窗口变化则中止。游戏以管理员权限运行时，需以管理员身份运行可可助手；权限不匹配会在输入前提示并停止。取消/失败保存可重试图片证据，不覆盖原生库存。

识别结果是独立视觉批次；原图、OCR原文、角色识别和状态候选在诊断区。主词条与强化等级在右侧面板可见且位置匹配时直接读取；主词条推算值另列，隐藏字段与真实实例UID保持未知。修正只改变视觉记录，不改变游戏装备。

## 构建和验收命令

```powershell
.venv-ocr/Scripts/python.exe -m pip install -r desktop/requirements-ocr.txt
.venv-ocr/Scripts/python.exe scripts/prepare_vision_models.py
.venv-ocr/Scripts/python.exe scripts/check_vision.py
.venv-ocr/Scripts/python.exe scripts/check_vision_real_ocr.py
.venv-ocr/Scripts/python.exe scripts/check_vision_upstream.py
node scripts/check_vision_browser.cjs
.venv-ocr/Scripts/python.exe desktop/build.py user --dist-dir dist/windows/vision-preview
```

真实模型测试使用build/ocr-real-fixtures中的合成图；形状源模板随资源保存。上游回归脚本读取已固定提交研究源码，运行的是测试替身，未向游戏发送输入。实际EXE提供--vision-self-test报告路径参数，以合成图验证内置模型、驱动/卡带解析及鼠标依赖；--smoke-report验证用户界面。

2026-10-08流程修复：非主动取消的采集异常自动识别已有图片，不再将整批标成OCR失败。采集原因保存在capture_error；主动取消保留待识别状态，真正OCR失败仍可重试。修复版位于dist/windows/vision-flow-fix-preview/KekeAssistant.exe。9项服务回归、Chrome及三张真实截图模拟采集中断验证通过。

### 2026-10-08 并发识别、鼠标定位及NEW语义修正
- 服务改为采集生产线程+单个OCR消费线程，有界队列32张；鼠标/手柄/NEW均以保存完成回调投递，结果持续持久化并显示已截图/已识别。临时图先复制到独立证据路径，关闭源扫描器的最终文件移动，避免解析途中路径消失。只用一个推理线程复用模型，未增加多个OCR模型实例。
- 鼠标自有VerifiedMouseScanner不再使用固定轮数/周期补偿。检测实际滚动条滑块，证明顶部后开始；小步滚动跟踪原选中行，核对稳定和坐标偏移再点下一行。采用较慢输入与3帧面板稳定确认，定位失败停止，保留已采集结果。
- NEW删除无条件首件probe，只找到装备网格内NEW才采集；无NEW零截图返回明确提示。先校验列表顶部，滑动起点改到列表内部；标签未消失、列表未移动或页数过大停止，避免重复截图和空扫描循环。
- 12项回归通过，包括捕获任务未返回时已产生OCR结果、无NEW不保存probe、回顶检测与反馈滚动。Chrome界面通过。真实无NEW截图匹配为零标签。
- 用户批准管理员前35件跨页实机。源扫描诊断确认1–28和29–35、28/28网格预检、18次小步滚动、反馈行偏移7px。第一张滑块在顶部；旧末行与新首行七个等级标签匹配分数0.847–0.990。35张全部解析成功，失败0；采集尚未结束时日志为已截图28、已识别11，真实并发得到验证。
- 抽样包装器曾将root与temp同名副本重复计数，导致测试批次partial/capture_error；源报告实际captured=35、图像唯一数35、OCR记录35。已修正包装器按唯一文件名计数。该错误不在用户扫描实现中；抽样完整性仍为false，不声称1431件全量验证。
- 最新预览dist/windows/vision-stream-preview/KekeAssistant.exe；手柄原导航不改，仅增加逐图回调。NEW真实全遍历与1431全量仍未验收。

### 2026-10-08 停止采集后继续OCR与本地批次目录
- 旧版“终止”/F8共用全任务stop事件，导致已采集的图片也停止识别。新增capture_stop事件，F8及停止采集只停止游戏操作；剩余图片自动进入/排空OCR队列。单独“停止全部”及关闭程序仍取消全部工作。
- 停止采集期间禁止新游戏输入，已保存但未收到回调的图片也会补投递；识别期间任务running持续为true，不能并行开启第二批。采集未完成保持partial/complete=false，不能宣称全库存。
- 每次新扫描独立账号hash/批次ID/images目录，保存原图及batch.json；重试复用原批次。界面与历史显示实际绝对路径，提供打开截图文件夹按钮，采集时按钮禁用以避免切前台中断。
- 15项服务测试通过，包含F8停采集后排空全部已保存图、目录独立及路径校验。真实OCR模型处理3张实际游戏截图，在停止采集后仍得到3条记录、0待识别；报告build/vision-stop-real-report.json。没有操作游戏或修改既有账号批次。
- Chrome界面测试通过。浏览器首次运行读到上一版build/desktop/public导致路径框断言失败，刷新打包资源后复测通过，避免误判为产品数据字段问题。
- 新预览包dist/windows/vision-stop-preview/KekeAssistant.exe，不覆盖当前用户运行的旧程序。
