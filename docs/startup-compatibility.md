# 《异环》部署后启动闪退排查

## 统一导出与独立工具

1.22 预览版保留原来的「诊断日志 → 导出诊断包」。先确认游戏程序目录，点击导出并确认采集范围。无需开启风险模式。没有游戏目录或缺少部分记录时仍能导出。导出成功后打开本地文件夹，最近五份由助手保留。玩家自行检查内容后决定是否分享，不自动上传。

| 文件 | 内容 |
| --- | --- |
| 诊断摘要.txt | 版本、是否找到宿主、运行库警告和已有故障记录数量 |
| system.json | 系统、处理器、显卡以外的显示参数、内存、剩余空间、WebView2、软件资源校验、运行库与 Windows 崩溃事件 |
| assistant.json | 助手、安装和更新的事件统计、近期操作、异常类型、出错代码位置、已有助手转储的筛选字段 |
| game.json | 显卡驱动、游戏文件摘要、图形运行库、游戏卡死与显示驱动重置记录、游戏日志中能识别的阶段、游戏崩溃与 WER 报告摘要 |
| deployment.json | 组件部署、移除和文件核对的近期时间线 |

单独排查旧客户端时可解压 KekeLaunchReport.exe，选择实际的 HTGame.exe，选择现象并点击「开始采集」。先导出第一份 ZIP。工具支持在同一窗口继续做第二次对照采集，导出 snapshot-1.json、snapshot-2.json、comparison.json 和摘要。独立版能检查已有助手日志，不检查运行中客户端的内置资源。两种形式都只导出允许的字段，原始日志、命令行、转储内存页、账号资料和截图不随包发送。

若游戏已退出，可在「读取数据」核对同一目录，点击「移除助手部署的组件」，用原启动器测试一次。若提示无记录、文件变化或保留同名文件，请记录提示，不要手动删除系统或游戏文件。无需为了收集证据强行重现崩溃。若使用内置诊断，测试后再导出一份 ZIP，一并反馈发生时间。禁用风险模式和关闭助手不会移除已写入游戏目录的文件。

## 1.13 故障与后续版本的关系

1.13 的一个案例包含 9 条 `HTGame.exe` 访问冲突，6 条为 `d3d12.dll_unloaded`，3 条为 `unknown`。早期 10 次部署请求因未选择程序目录失败。导出的 `user.log` 在首次崩溃前约 20 分钟截断，后续写入与加载情况未知。原诊断包没有保留模块路径、偏移和版本，不能确定故障 DLL 的来源。

| 助手 | 宿主 SHA-256 前 12 位 | 变化 |
| --- | --- | --- |
| 1.13、1.14 | `979183ee70e8` | 两版宿主相同 |
| 1.15 至 1.17 | `658cd9a4f80b` | 1.15 更换宿主并恢复自动 UID，1.16、1.17 沿用 |

以上版本的 Core、四个插件及其签名一致。1.15 增加的 UID 功能和 1.16 新增的配装功能无法解释原先的 1.13 故障。1.17 改善了部署前检查、旧组件移除和故障定位。

## 如何读报告

- `timeline` 只保留本机时间、助手版本、部署或移除请求与完成状态、文件核对结果等字段。`stage=request` 仅表示发起操作。核对 `stage=complete`、`all_files_match` 和 `disk_check`。缺少完成记录时不要假定成功。
- `native.host` 和 `native.files` 是检查时的磁盘状态。`state=previous` 表示匹配历史清单，`managed=true` 表示有对应部署记录且宿主哈希一致。`host_written_utc` 仅在本修订写入宿主后可用。旧版部署可能没有此时间。
- `events` 记录系统确认的游戏崩溃。`module_location` 区分程序目录、系统目录、其他目录和未知位置。`timestamp_matches` 比较异常模块与现存文件的 PE 时间戳，同一时间戳可能对应多个文件。`process_age_ms` 是进程创建至 Windows 生成事件的间隔，可能包含报错处理时间。`event_query=unavailable` 表示查询失败。参阅[微软的应用崩溃排查说明](https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/troubleshoot-application-service-crashing-behavior)。
- `native.runtime_libraries` 同时记录系统和游戏目录的 VC++ 文件。Combat 直接依赖 `msvcp140_atomic_wait.dll`，旧检查漏掉了这一项。游戏程序目录中的同名库可能优先于系统目录，实际加载顺序还受运行环境影响。14.44 来自随包 DLL 的链接器版本，旧版本仅提示风险。参阅 [Windows DLL 搜索顺序](https://learn.microsoft.com/en-us/windows/win32/dlls/dynamic-link-library-search-order)和 [MSVC 版本兼容说明](https://learn.microsoft.com/en-us/cpp/porting/binary-compat-2015-2017)。

1.22 的导出包只保留结构化日志字段。每份助手日志统计最近 3 MiB 内的可识别事件，重点保留最近 300 条操作和 120 条错误线索。时间线最多保留 150 条。系统和游戏可能未生成崩溃文件。没有匹配记录不能排除故障，跨安装目录的记录应先比对时间和 directory_match。

## 离线验证与构建

从项目根目录使用已装好 `desktop/requirements-ocr.txt` 的 Python 3.12 环境。以下检查不需要启动游戏。

```powershell
.\.venv-ocr\Scripts\python.exe desktop/check_startup_compatibility.py
.\.venv-ocr\Scripts\python.exe desktop/check_launch_report.py
node scripts/check_diagnostics_browser.cjs
.\.venv-ocr\Scripts\python.exe scripts/check_compat_16.py
node scripts/check_game_directory_browser.cjs
.\.venv-ocr\Scripts\python.exe -m PyInstaller --onefile --windowed --noupx --name KekeLaunchReport --icon "$PWD\desktop\assets\mint-avatar.ico" --specpath build/startup-check --workpath build/startup-check/work --distpath dist/windows/launch-diagnostics-2 --add-data "$PWD\desktop\native\component-identity.json;native" desktop/launch_report.py
```

命令行验收可用 `KekeLaunchReport.exe --game-exe "完整路径\HTGame.exe" --output "新文件.zip"`。工具拒绝覆盖已有报告。打包时只需要组件清单，无需把游戏插件、Core 或个人数据打入检查工具。
