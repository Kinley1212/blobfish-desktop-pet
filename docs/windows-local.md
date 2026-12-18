# Windows 本地版

Windows 本地版是水滴鱼的纯本地桌宠发行形态。它使用仓库中的 Electron 运行时，并复用角色、语言、饰品、闹钟、计时与任务状态等共享资源；它不是 Swift / AppKit 程序的交叉编译产物。

## 产品边界

| 能力 | Windows 本地版 | 说明 |
| --- | --- | --- |
| 普通角色台词、点击与抚摸反应 | 保留 | 「不含对话」只指独立分支对话，不会让角色变成完全沉默 |
| 拖动、甩动、惯性、边界回弹、水平／垂直游动 | 保留 | 使用 Electron 的 Windows 窗口与多屏坐标 |
| 捏鱼、角色、表情与普通饰品 | 保留 | 继续读取共享 pack |
| 闹钟、快速计时、倒数与持钟规则 | 保留 | 快速计时只在最后 15 分钟持钟 |
| Codex / Claude Code 任务状态 | 保留 | 本机插件经 PowerShell sender 和 Windows named pipe 投递，不上传对话正文 |
| 性能面板与内存保护 | 保留 | 显示系统与水滴鱼进程的 CPU / RAM；活动任务期间不自动退出 |
| 电池提醒 | 保留 | 通过本机 CIM `Win32_Battery`；没有电池的台式机静默跳过 |
| 日历提醒 | 平台替代 | 只读 Classic Outlook 默认日历；未安装或只使用 New Outlook 时显示「不可用」 |
| 系统提示音 | 平台替代 | 使用 Windows Media / SystemSounds，不打包 Apple 音效 |
| 串门 | 移除 | 运行时不开启，也不移植相关服务 |
| 鱼鱼传话、鱼鱼码、消息历史与邮箱 | 移除 | Windows 包排除专用消息饰品，不保存密钥或私钥 |
| 独立角色对话、聊天邀请与小游戏 | 移除 | 普通场景台词仍然保留 |
| 应用内自动更新 | 保留 | 仅 x64 NSIS；专用 manifest、固定资产名、大小与 SHA-256 校验 |

`src/core/product-profile.js` 是运行时与打包阶段共用的功能边界。Windows 必须在 preload、IPC、菜单和计时器层都不暴露角色对话入口；`scripts/package-win.js` 还会从 `app.asar` 排除专用对话代码、对话包、小游戏和消息饰品。

## 布局与运行规则

- Windows 把可拖动、甩动和碰撞的角色身体留在 pet window，把任务卡、倒数、闹钟道具、普通台词和性能面板放入独立透明的 scene overlay；响铃卡片的稍后提醒／关闭按钮由第三个紧凑 alert window 承接。`src/core/pet-scene-layout.js` 是这些附着元素的统一布局入口；附着 UI 不得重新并入身体碰撞边界。
- scene overlay 始终穿透鼠标，只有 alert window 接收响铃操作，避免大面积透明窗口形成不可见点击墙。角色、scene 或 alert 锚点不变时不重复移动原生窗口，避免常驻路径持续重排。
- Windows 的角色悬停由主进程定时读取光标与 pet window 几何，不依赖 Electron 对穿透窗口转发鼠标事件；该判定只暂停自主游动，不能截停拖拽后的惯性运动。
- 任何 Codex / Claude 活动任务都会阻止空闲台词。内存保护达到普通持续阈值或 emergency 阈值时，也必须等活动任务、设置窗口、快捷时钟、正在响铃的提醒和更新安装全部结束后才可退出。
- 日历 upcoming 阈值统一为开始前 15 分钟；同一当地日期内至少 6 个非全天事件才触发 busy-day。Windows 数据源严格限定为本机 **Classic Outlook** 默认日历；New Outlook、未安装 Outlook 或 COM 不可用时返回 `unavailable`。
- 性能面板同时显示系统 CPU / RAM 与水滴鱼进程 CPU / RAM；`appMemoryPercent` 是应用进程内存占物理内存的比例，不能拿 MB 数值冒充百分比。

## 平台服务

- 托盘使用打包的 `resources/windows/AppIcon.ico`，左键打开设置、右键显示快捷菜单；不依赖 macOS 的菜单栏文字图标。
- `scripts/windows-agent-event-sender.ps1` 对 stdin、事件名、provider、session / turn ID 和 lease 文件大小做边界校验。AgentBridge、IntegrationManager 与 sender 必须收到同一个 AppData 原始绝对伪 socket 路径，再各自从它推导 named pipe、settings 与 lease 目录；不能把已经哈希后的 pipe 名反向当作路径。
- sender 的 lease 判断与写入必须在同一个 session lock 中完成。延迟到达的旧 `started` 不得覆盖较新的 active 或 terminal generation，terminal 后不得复活；prune 遇到 refresh lock 必须跳过本轮，不能删除并发写入的新 lease。这些 race 需要 Windows-only 测试继续约束。
- 安装插件时会把 Windows PowerShell sender 的 hook deadline 提高到至少 5 秒；这是为 PowerShell 5.1 首次冷启动预留时间，仍然是有界等待。
- `scripts/windows-calendar-helper.ps1` 只访问本机 Classic Outlook COM；错误只返回一般化的 `unavailable`，不把日历内容上传到外部服务。
- Windows sender、日历 helper、ICO 和集成插件均以 `extraResources` 放在 `app.asar` 外，主程序使用固定资源路径，不从网络下载脚本。
- Portable EXE 启用登录启动时必须注册 electron-builder 提供的 `PORTABLE_EXECUTABLE_FILE` 外层可执行文件；`process.execPath` 指向一次性解压目录中的内部进程，重启后不可复用。已安装 NSIS 版本才使用稳定的 `process.execPath`。
- Windows 专用文案必须在通用 i18n 和配置／角色文案渲染完成后重新应用。只在初始化时调用一次会被后续 `applyUiLocale` 或 `renderConfig` 覆盖；当前 `applyPlatformCopy()` 在这些渲染末尾重入，新增平台文案也要保持同一顺序。

## 应用内更新

- Windows x64 只读取正式 GitHub Release 的专用 `blobfish-windows-latest.json`，并只接受名称与版本严格匹配的 `Blobfish-Windows-Local-X.Y.Z-x64-Setup.exe`。
- 下载在 AppData 的唯一暂存目录中完成；HTTP 长度、实际字节数和 manifest 中的 SHA-256 都一致后才把 partial 文件提升为可执行文件，启动 NSIS 前会再次校验。
- 安装器以固定参数、`shell: false` 和当前用户权限启动，静默覆盖完成后由 electron-builder 的 `--force-run` 语义重新打开新版；不要求管理员权限，也不要求代码签名。当前安装包刻意保持未签名；SHA-256 只能证明文件与本仓库 Release 清单一致，不能建立 Windows 验证发布者身份，SmartScreen 仍可能出现。

## 构建与产物

Windows 目前只支持 x64。正式打包必须在 Windows x64 或 `windows-latest` GitHub Actions runner 上执行：

```powershell
npm ci
npm test
npm run package:win:x64
```

输出目录为 `release/windows-x64/`，包含：

```text
Blobfish-Windows-Local-X.Y.Z-x64-Setup.exe
Blobfish-Windows-Local-X.Y.Z-x64-Portable.exe
Blobfish-Windows-Local-X.Y.Z-x64.zip
```

稳定版发布任务还会执行 `node scripts/generate-windows-release-manifest.js release/windows-x64`，在同一目录生成 `blobfish-windows-latest.json`。NSIS 安装包是当前用户安装，不要求管理员权限。Windows 包目前不做代码签名，首次下载可能触发 SmartScreen；项目不得把未签名包描述成已签名或已验证发布者。

根 `package.json` 的 `1.4.5` 是 Electron 源码线的历史版本。打包时 `scripts/package-win.js` 从 `native-appkit/App/Info.plist` 读取当前产品版本并注入成 Windows 包版本；在建立统一版本源前，不要手动把根版本改成发布版本。

`.github/workflows/windows-local.yml` 继续负责 Windows 测试、包结构检查、PowerShell smoke test 和短期 Actions artifact，它是验证 workflow，不负责正式发布。推送与 `Info.plist` 版本一致的 tag 时，`.github/workflows/release.yml` 已配置 Windows x64 job：构建 Setup、Portable 与 ZIP；稳定 tag 另生成专用 manifest；最终 publish job 把 Windows 资产与 macOS 资产附到同一个 GitHub Release。Pre-release 不发布 Windows 稳定频道 manifest。

## 验收边界

在非 Windows 主机上可以验证配置、资源清单、语言／闹钟逻辑、named-pipe 映射、脚本静态语法和 `app.asar` 排除规则，但不能据此声称 EXE 已在真机运行。截至 2026-08-23，这一轮新增的 Windows CI／正式 tag 流程尚未取得受确认的成功运行，Windows 真机与 GUI 也仍未验收，因此本文只说明「已配置」的发布行为，不声称已经产出 EXE。每次准备公开 Windows 包时至少还要在真实 Windows 上验证：

- NSIS 安装、卸载、Portable 与 ZIP 启动；
- 托盘、登录启动、深色模式和系统缩放；
- 多屏、负坐标、拖动、甩动与四边碰撞；
- PowerShell sender → named pipe → 任务卡完整链路；
- 无电池、无 Classic Outlook、只有 New Outlook、CLI 未安装等降级路径；
- 应用内检查、下载、SHA-256 失败、NSIS 静默安装、重启与更新中退出保护。

视觉检查仍需项目负责人明确批准；自动化深色 CSS 和结构测试不能替代人工视觉验收。
