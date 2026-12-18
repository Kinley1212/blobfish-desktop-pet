<div align="center">

<img src="src/packs/characters/blobfish-wotou/art/character.svg" alt="水滴鱼" width="180">

# 水滴鱼 · Blobfish Desktop Pet

一只住在 macOS 与 Windows 桌面上的水滴鱼。会游泳、会碎碎念、会提醒你下班，还能自己捏形状、换表情、戴帽子。<br>
A blobfish for macOS and Windows — it swims, mutters, reminds you to log off, and lets you reshape its face and dress it up.

**[中文](#中文) · [English](#english)**

[当前本地交接 / Local handoff](HANDOFF.md)

![platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-1f2328?style=flat-square)
![native](https://img.shields.io/badge/native-Swift%20%2F%20AppKit-f05138?style=flat-square)
![windows](https://img.shields.io/badge/Windows-Electron-47848f?style=flat-square)
![macOS](https://img.shields.io/badge/macOS-%E2%89%A513.0-1f2328?style=flat-square)
![version](https://img.shields.io/badge/version-2.9.1-c87d95?style=flat-square)

</div>

---

## 中文

### 这是什么

项目有两个明确的发行形态：macOS 使用 Swift、AppKit 与 SwiftUI 原生实现；Windows x64 使用 Electron 本地版。两者都提供透明置顶桌宠、游动、提醒、捏鱼、闹钟／计时与 Codex / Claude Code 任务卡。Windows 本地版按产品要求移除了串门、鱼鱼传话、独立角色对话与小游戏，普通台词气泡仍然保留。完整边界见 [Windows 本地版说明](docs/windows-local.md)。

### 功能

**互动**

- 点击会变形流泪（被揍），拖拽可以随便丢，甩出去有惯性和边界回弹
- 鼠标停在身上它就停下来；来回撫摸会脸红、说话，越摸反应越夸张
- 支持水平（沿底部）和垂直（沿边缘）两种游动方式

**捏鱼**

- 身体、鱼鳍可换轮廓预设，眼睛、嘴巴、鼻子可调大小和位置
- 所有调整存在配置里、渲染时叠加，**角色美术文件不会被改动**，随时一键还原
- 每只角色分别保存，互不影响

**表情与饰品（92 件）**

| 位置 | 数量 | 举例 |
| --- | --- | --- |
| 表情 | 31 | 晕、生气、困、撒娇、可怜、得意、心动、慌张、害羞、认真、财迷、吐舌…… |
| 头顶 | 32 | 草帽、贝雷帽、礼帽、渔夫帽、学士帽、猫耳、兔耳、轻松熊鸭舌帽…… |
| 眼镜 | 11 | 圆框眼镜、墨镜、爱心镜、星星镜、方框眼镜、轻松熊眼镜…… |
| 手边 | 18 | 咖啡杯、珍珠奶茶、冰淇淋、甜甜圈、小雨伞、小手机、轻松熊玩偶…… |

饰品可调大小、宽高和位置，**每件各自记住自己的数值**，换来换去不会丢。说话时还会按场合临时借用表情——被揍会惊慌，任务做完会得意，快到饭点会饿——气泡消失后换回你选的那个。

**提醒与集成**

- 吃饭、下班、半小时提醒，可配置时间与开关；安静时段内不打扰
- 工作日早晨 / 休息日白天的每日首次问候
- Codex / Claude Code 任务状态桥接，任务完成可播放系统提示音
- 锁屏唤醒、低电量提醒、日历日程提醒（日历默认关闭）；日程在最后 15 分钟提示，6 个定时事件起提示忙碌
- 性能面板同时显示系统与水滴鱼进程的 CPU / RAM；有活动任务时暂停空闲碎碎念，也不会触发内存保护自动退出
- macOS 可在「设置 → 性能与更新」开启「显示 AI 用量」。把 UsageNow 1.2 或以上安装到「应用程序」，并在 UsageNow 中启用 Codex、Claude Code 和 Antigravity。水滴鱼读取其本地用量快照，显示剩余额度、重置时间和倒计时。Claude Code 的额度查询需在 UsageNow 中开启对应选项。[UsageNow 安装与说明](https://github.com/usagenow/usagenow/releases/latest)

**鱼鱼传话（仅 macOS 原生版）**

- 两位朋友通过私下交换鱼鱼码完成配对，让水滴鱼替自己传一句话
- 正文在本机端到端加密，中转服务只保存限时密文；设备私钥保存在 macOS Keychain
- 原生 Intel 与 Apple Silicon 使用同一协议，详见 [鱼鱼传话设计](docs/fish-messenger.md)

**可扩展**

角色、语言、饰品都是独立资源包，加内容不用改代码。

### 安装运行

#### macOS

从 [GitHub Releases](https://github.com/Kinley1212/blobfish-desktop-pet/releases/latest) 下载与 Mac 芯片匹配的原生安装包：

```bash
BlobfishNative-X.Y.Z-macOS-arm64.zip  # Apple Silicon
BlobfishNative-X.Y.Z-macOS-x64.zip    # Intel
```

右键鱼本体、或点击菜单栏的 🐟 打开设置。

#### Windows x64 本地版

Windows 版提供当前用户 NSIS 安装包、Portable EXE 与 ZIP。右键角色或系统托盘图标打开快捷菜单，左键托盘图标打开设置。角色本体、被动场景与可交互闹钟提示分属三个透明窗口：scene overlay 统一安排任务卡、倒数、闹钟道具、台词和性能面板，紧凑 alert window 只承接稍后提醒／关闭按钮，所有附着元素都不会参与角色身体的屏幕碰撞。

Windows x64 支持应用内更新：它只读取专用的 `blobfish-windows-latest.json`，下载准确匹配的 NSIS Setup，并在启动前核对大小与 SHA-256。更新流程不以代码签名为前提；当前 Windows 包仍是未签名产物，这项校验不等于验证发布者，下载或安装时仍可能触发 SmartScreen。Windows 日历只支持本机 **Classic Outlook** 默认日历；New Outlook 不提供这条 COM 接口，会显示「不可用」。

```text
Blobfish-Windows-Local-X.Y.Z-x64-Setup.exe
Blobfish-Windows-Local-X.Y.Z-x64-Portable.exe
Blobfish-Windows-Local-X.Y.Z-x64.zip
blobfish-windows-latest.json
```

开发打包需在 Windows x64 上执行 `npm ci && npm test && npm run package:win:x64`。`.github/workflows/windows-local.yml` 继续用于 Windows 验证与短期 Actions artifact；推送版本一致的正式 tag 时，`.github/workflows/release.yml` 已配置为构建 Windows x64，并把 Setup、Portable、ZIP 与稳定版专用 manifest 附到同一 GitHub Release。

截至本次交接，这套新 Windows CI 尚未完成一次受确认的成功运行，EXE 也尚未在 Windows 真机或 GUI 中验收，因此不能把「workflow 已配置」写成「安装包已经产出或验证」。任何人工视觉检查仍需维护者明确批准。

### 打包成 App

```bash
cd native-appkit
make archive ARCH=arm64   # Apple Silicon
make archive ARCH=x86_64  # Intel
```

会生成对应架构的纯 Swift / AppKit App、做 ad-hoc 本地签名，并把 zip 写入 `native-appkit/.build/`。正式 GitHub Release 会由 CI 同时构建两种架构。

> 原生 App 最低支持 macOS 13；macOS 14 及更新系统会使用新版 EventKit 日历授权接口。
>
> 本项目是自用桌宠，正式 GitHub Release 同样采用 ad-hoc 签名，不使用付费 Apple Developer ID，也不做 Apple notarization。macOS 首次打开时可能显示“无法验证开发者”，可在“系统设置 → 隐私与安全性”中确认打开。

### 发布可自动更新的版本

设置里的“检查 GitHub 更新”只读取 GitHub 的正式 Release。PR、分支、Draft Release 和 Pre-release 都不会被当成可安装更新。

macOS 更新器会在应用内完成下载和校验，再直接启动受约束的后台安装助手，不会打开终端。若当前应用目录不可写（例如普通账户使用系统“应用程序”目录，或应用正在 macOS 隔离路径中运行），新版会自动安装到当前用户的 `~/Applications` 文件夹，不要求管理员权限；旧版会保留。Windows 则使用前述专用 manifest 与 SHA-256 流程启动当前用户 NSIS 安装包。

发布稳定 `vX.Y.Z` 时，Release assets 至少包含 Mac 与 Windows 自动安装需要的完整安装包：

```text
BlobfishNative-X.Y.Z-macOS-arm64.zip
BlobfishNative-X.Y.Z-macOS-x64.zip
blobfish-native-latest.json
Blobfish-Windows-Local-X.Y.Z-x64-Setup.exe
Blobfish-Windows-Local-X.Y.Z-x64-Portable.exe
Blobfish-Windows-Local-X.Y.Z-x64.zip
blobfish-windows-latest.json
```

推送与 `Info.plist` 版本一致的 `vX.Y.Z` tag 后，`.github/workflows/release.yml` 会分别构建 macOS arm64 / x86_64 与 Windows x64，生成两套专用更新清单，并把它们附到同一正式 Release。Release 资产文件名保持纯英文/ASCII；应用会按平台读取清单、选择架构并校验 SHA-256。Pre-release 仍会附 Windows 手动安装包，但不会生成稳定频道的 Windows manifest。

### 加一件自己的饰品

新建一个文件夹就行，不用碰代码：

```
src/packs/accessories/my-hat/
├── manifest.json
└── art/accessory.svg
```

```json
{
  "id": "my-hat",
  "displayName": "我的帽子",
  "version": 1,
  "slot": "hat",
  "art": "art/accessory.svg",
  "anchor": { "x": 50, "y": 74 }
}
```

图画在 `viewBox="0 0 100 100"` 里，`anchor` 是这张图上要贴到角色挂点的那个点。重启后设置里就能选到。角色只要在自己的 manifest 里声明挂点位置，就能共用整套饰品。

### 项目结构

```
src/
├── main.js              主进程：窗口、移动、提醒、托盘、IPC
├── renderer.js          桌宠窗口：互动、动画、饰品渲染
├── settings.js/.html    设置界面
├── core/                纯逻辑模块（有测试覆盖）
└── packs/
    ├── characters/      形象包（水滴鱼、窝窝头版、小草团）
    ├── languages/       语言包
    └── accessories/     饰品与表情
docs/                    各子系统的设计文档
test/                    Node 内置测试
```

### 开发

```bash
npm test
```

详细文档：[形象包](docs/character-packs.md) · [语言包](docs/language-packs.md) · [设置](docs/settings.md) · [系统集成](docs/system-integrations.md) · [任务集成](docs/agent-integrations.md)

### 隐私

主 App 不声明摄像头、麦克风、蓝牙或任意网络加载权限。日历用途声明只存在于独立助手中，且日历功能默认关闭。任务集成默认不上传任何对话内容，任务标题需要手动开启。

### 作者

[Kinley Liao](https://github.com/Kinley1212) · [Corwin2828](https://github.com/Corwin2828)

---

## English

### What is this

The project now has two explicit distributions: a native Swift / AppKit / SwiftUI app for macOS, and an Electron-based local edition for Windows x64. Both provide the transparent always-on-top pet, movement, reminders, customization, alarms / timers, and Codex / Claude Code task cards. By design, Windows Local omits visits, Fish Messenger, the standalone branching pet dialogue, and mini-games; ordinary speech bubbles remain. See [Windows Local](docs/windows-local.md) for the exact boundary.

### Features

**Interaction**

- Click it and it squashes and cries; drag it anywhere; fling it and it carries momentum and bounces off the screen edges
- It stops swimming while your cursor rests on it, and blushes and talks when you stroke it back and forth — the longer you keep going, the more it gives in
- Swims either horizontally along the bottom or vertically along an edge

**Shape editor**

- Swap body and fin silhouettes between presets; resize and reposition the eyes, mouth and nose
- Every tweak lives in your config and is layered on at render time — **the character art files are never modified**, so one click puts everything back
- Saved separately per character

**Expressions and accessories (92 pieces)**

| Slot | Count | Examples |
| --- | --- | --- |
| Expression | 31 | dizzy, angry, sleepy, coy, pitiful, proud, smitten, panicked, shy, determined, tongue-out… |
| Head | 32 | straw hat, beret, top hat, bucket hat, graduation cap, cat ears, bunny ears, Rilakkuma caps… |
| Eyewear | 11 | round glasses, sunglasses, heart glasses, star glasses, square glasses, Rilakkuma glasses… |
| Hand | 18 | coffee, bubble tea, ice cream, donut, umbrella, phone, lollipop, Rilakkuma plushie… |

Accessories can be resized and repositioned, and **each piece remembers its own fit** — swapping between two hats never loses either one's adjustment. Speech also borrows an expression to suit the moment: alarmed when punched, proud when a task finishes, hungry near lunchtime. Whatever you picked comes back when the bubble goes.

**Reminders and integrations**

- Lunch, end-of-day and half-hour reminders with configurable times; quiet hours keep it silent
- A first greeting of the day, separately configurable for workdays and days off
- Codex / Claude Code task-status bridge, with an optional system chime on completion
- Wake-from-lock, low-battery and calendar reminders (calendar is off by default); upcoming events are announced in the final 15 minutes and a count of six timed events triggers the busy-day reminder
- The performance panel shows both system and pet-process CPU / RAM; active tasks suppress idle chatter and prevent a memory-protection exit

**Extensible**

Characters, languages and accessories are all self-contained packs — adding content takes no code.

### Getting started

#### macOS

Download the native package matching your Mac from [GitHub Releases](https://github.com/Kinley1212/blobfish-desktop-pet/releases/latest):

```bash
BlobfishNative-X.Y.Z-macOS-arm64.zip  # Apple Silicon
BlobfishNative-X.Y.Z-macOS-x64.zip    # Intel
```

Right-click the fish, or click the 🐟 in the menu bar, to open settings.

#### Windows x64 Local

Windows Local produces a per-user NSIS installer, a portable EXE, and a ZIP. Right-click the pet or tray icon for quick actions; left-click the tray icon to open Settings. The pet body, passive scene, and interactive alarm alert use three transparent windows: the scene overlay lays out tasks, countdowns, the alarm prop, speech, and performance, while a compact alert window handles snooze and dismiss without adding any attached element to the pet's collision bounds.

Windows x64 supports in-app updating through the dedicated `blobfish-windows-latest.json` manifest. It downloads only the exact NSIS Setup and verifies its size and SHA-256 before launch. The update protocol does not require a code signature, but current Windows packages are still unsigned; hashing does not establish a verified publisher and SmartScreen may still appear. Windows calendar reminders support only the local **Classic Outlook** default calendar. New Outlook does not expose the required COM interface and is reported as unavailable.

```text
Blobfish-Windows-Local-X.Y.Z-x64-Setup.exe
Blobfish-Windows-Local-X.Y.Z-x64-Portable.exe
Blobfish-Windows-Local-X.Y.Z-x64.zip
blobfish-windows-latest.json
```

Build on Windows x64 with `npm ci && npm test && npm run package:win:x64`. `.github/workflows/windows-local.yml` remains the validation and short-lived Actions-artifact workflow. For a matching formal tag, `.github/workflows/release.yml` is configured to build Windows x64 and attach Setup, Portable, ZIP and the stable-channel manifest to the same GitHub Release.

As of this handoff, the new Windows CI path has not had a confirmed successful run, and no EXE has been accepted on real Windows hardware or through GUI testing. “Workflow configured” must not be presented as “package produced or verified.” Any manual visual inspection still requires the maintainer's explicit approval.

### Packaging

```bash
cd native-appkit
make archive ARCH=arm64   # Apple Silicon
make archive ARCH=x86_64  # Intel
```

Each command creates the matching pure Swift / AppKit app, applies an ad-hoc local signature and writes the zip to `native-appkit/.build/`. The GitHub Release workflow builds both architectures.

> The native app supports macOS 13 and uses the newer EventKit calendar authorization API on macOS 14 and later.
>
> This is a personal-use desktop pet. Formal GitHub Releases also use ad-hoc signing and are not notarized with a paid Apple Developer ID. On first launch, macOS may report that it cannot verify the developer; the app can be explicitly allowed in System Settings → Privacy & Security.

### Publishing an auto-updatable version

The “Check GitHub Updates” button in Settings only reads formal GitHub Releases. PRs, branches, Draft Releases and pre-releases are intentionally ignored.

On macOS, the updater downloads and verifies the matching package inside the app, then launches a constrained background helper directly. It does not open Terminal; SHA-256, bundle identity, version, architecture and code-signature checks still run before the new app is promoted, and a failed launch rolls the new copy back. If the current app directory is read-only, the verified update is installed in the current user's `~/Applications` folder without requesting administrator access; the old copy is left untouched. Windows instead launches the per-user NSIS installer through the dedicated manifest and SHA-256 flow described above.

When publishing a stable `vX.Y.Z`, attach the complete macOS and Windows packages required by their in-app updaters:

```text
BlobfishNative-X.Y.Z-macOS-arm64.zip
BlobfishNative-X.Y.Z-macOS-x64.zip
blobfish-native-latest.json
Blobfish-Windows-Local-X.Y.Z-x64-Setup.exe
Blobfish-Windows-Local-X.Y.Z-x64-Portable.exe
Blobfish-Windows-Local-X.Y.Z-x64.zip
blobfish-windows-latest.json
```

Push a `vX.Y.Z` tag that matches the version in `Info.plist`. `.github/workflows/release.yml` is configured to build macOS arm64 / x86_64 and Windows x64, generate their dedicated update manifests, and attach them to one formal Release. Keep asset filenames ASCII-only; each app reads its platform manifest, selects the architecture and verifies SHA-256. Pre-releases still carry the manual Windows packages but do not publish the Windows stable-channel manifest.

### Adding your own accessory

Just add a folder — no code changes:

```
src/packs/accessories/my-hat/
├── manifest.json
└── art/accessory.svg
```

```json
{
  "id": "my-hat",
  "displayName": "My Hat",
  "version": 1,
  "slot": "hat",
  "art": "art/accessory.svg",
  "anchor": { "x": 50, "y": 74 }
}
```

Draw inside `viewBox="0 0 100 100"`; `anchor` is the point on your drawing that lands on the character's slot. Restart and it appears in settings. Any character that declares slot anchors in its own manifest can wear the whole wardrobe.

### Project layout

```
src/
├── main.js              Main process: window, movement, reminders, tray, IPC
├── renderer.js          Pet window: interaction, animation, accessory rendering
├── settings.js/.html    Settings UI
├── core/                Pure logic modules (covered by tests)
└── packs/
    ├── characters/      Character packs (blobfish, bun-shaped, grass buddy)
    ├── languages/       Language packs
    └── accessories/     Accessories and expressions
docs/                    Per-subsystem design notes
test/                    Node built-in test runner
```

### Development

```bash
npm test
```

Docs: [character packs](docs/character-packs.md) · [language packs](docs/language-packs.md) · [settings](docs/settings.md) · [system integrations](docs/system-integrations.md) · [agent integrations](docs/agent-integrations.md)

### Privacy

The main app declares no camera, microphone, Bluetooth or arbitrary network-load entitlements. The calendar usage description exists only in the separate helper, and the calendar feature is off by default. The task integration uploads no conversation content, and task titles are opt-in.

### Authors

[Kinley Liao](https://github.com/Kinley1212) · [Corwin2828](https://github.com/Corwin2828)
