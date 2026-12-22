# 《异环》部署后启动闪退排查

## 先保留现场，再验证移除结果

1. 关闭游戏。在移除或更新组件之前运行 `KekeStartupCheck.exe`，选择实际启动的 `HTGame.exe`，保存 JSON 报告。工具使用本机文件和 Windows 事件，不需要登录或联网。
2. 在可可助手的「读取数据 → DLL 原生读取」中核对同一目录。点击「检测环境」，记下 `d3d12.dll` 的版本状态和归属。无需开启风险模式即可点「移除助手部署的组件」。
3. 移除后再次核对文件明细。若显示没有部署记录、文件变化或同名文件保留，请先核对文件来源。不要手动删除系统文件、整个插件目录或来历不明的 DLL。
4. 退出助手，用原游戏启动器测试，记录时间和结果。若已恢复，先用截图导入。若仍闪退，保存第二份报告，对比宿主文件是否仍在、故障模块、偏移和进程存活时长。不要为了取证强行重现崩溃。

卸载或关闭助手、禁用风险模式都不会移除游戏目录的文件。自动更新助手也不会修改游戏目录中的旧宿主。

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

助手内置的诊断 ZIP 还包含脱敏滚动日志。常规日志保留整份，超过 3 MiB 的单个文件保留末尾完整行并标注。界面显示最近 100 行中的最后 16,000 字符。独立检查工具只保存筛选后的 JSON，不复制日志正文或游戏数据。

## 离线验证与构建

从项目根目录使用已装好 `desktop/requirements-ocr.txt` 的 Python 3.12 环境。以下检查不需要启动游戏。

```powershell
.\.venv-ocr\Scripts\python.exe desktop/check_startup_compatibility.py
.\.venv-ocr\Scripts\python.exe scripts/check_compat_16.py
node scripts/check_game_directory_browser.cjs
.\.venv-ocr\Scripts\python.exe -m PyInstaller --onefile --windowed --noupx --name KekeStartupCheck --icon "$PWD\desktop\assets\mint-avatar.ico" --specpath build/startup-check --workpath build/startup-check/work --distpath dist/windows/startup-check --add-data "$PWD\desktop\native\component-identity.json;native" desktop/startup_check.py
```

命令行验收可用 `KekeStartupCheck.exe --game-exe "完整路径\HTGame.exe" --output "新文件.json"`。工具拒绝覆盖已有报告。打包时只需要组件清单，无需把游戏插件、Core 或个人数据打入检查工具。
