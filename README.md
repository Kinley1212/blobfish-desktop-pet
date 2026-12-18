<div align="center">

<img src="src/packs/characters/blobfish-wotou/art/character.svg" alt="水滴鱼" width="180">

# 水滴鱼 · Blobfish Desktop Pet

一只住在 macOS 桌面上的水滴鱼。会游泳、会碎碎念、会提醒你下班，还能自己捏形状、换表情、戴帽子。<br>
A blobfish that lives on your macOS desktop — it swims, mutters, reminds you to log off, and lets you reshape its face and dress it up.

**[中文](#中文) · [English](#english)**

![platform](https://img.shields.io/badge/platform-macOS-1f2328?style=flat-square)
![native](https://img.shields.io/badge/native-Swift%20%2F%20AppKit-f05138?style=flat-square)
![macOS](https://img.shields.io/badge/macOS-%E2%89%A513.0-1f2328?style=flat-square)
![version](https://img.shields.io/badge/version-2.10.0-c87d95?style=flat-square)

</div>

---

## 中文

### 这是什么

一个用 Swift、AppKit 与 SwiftUI 编写的原生 macOS 桌面宠物。透明置顶窗口，不占程序坞，平时在屏幕边缘来回游动，到点提醒你吃饭下班，跑 Codex / Claude Code 任务时会在头顶显示任务卡片。仓库仍保留 Electron 1.4.5 源码作为旧版兼容与资源工具链。

### 功能

**互动**

- 点击会变形流泪（被揍），拖拽可以随便丢，甩出去有惯性和边界回弹
- 鼠标停在身上它就停下来；来回撫摸会脸红、说话，越摸反应越夸张
- 支持水平（沿底部）和垂直（沿边缘）两种游动方式

**AI 陪伴聊天（可选）**

- 在桌面鱼下方直接选择回复或打字，选项可折叠；聊天时保留轻微动作和表情反馈
- 接入兼容 Chat Completions 的 API 后现场生成对话；不接 API 仍可使用原有台词和小游戏
- 对话与记忆包含原始时间及时区，本地保存最多 300 条聊天消息、100 条长期记忆，总空间含临时写入不超过 3 MB
- 可选分享最近 3 天最多 6 条任务标题、最后状态与时间，让鱼能聊聊最近的工作
- 在「设置 → 台词 → AI 聊天」配置，密钥保存在 Keychain；详见 [AI 聊天说明](docs/ai-chat-desktop.md)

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
- 锁屏唤醒、低电量提醒、日历日程提醒（日历默认关闭）
- 在「设置 → 性能与更新」开启「显示 AI 用量」即可显示 Codex、Claude Code 与 Antigravity 的剩余额度、重置时间及倒计时。需要在「应用程序」中安装并运行 [UsageNow](https://github.com/usagenow/usagenow/releases/latest)，启用对应来源；Claude Code 需要单独开启实验性额度查询。

**鱼鱼传话**

- 两位朋友通过私下交换鱼鱼码完成配对，让水滴鱼替自己传一句话
- 正文在本机端到端加密，中转服务只保存限时密文；设备私钥保存在 macOS Keychain
- 原生 Intel 与 Apple Silicon 使用同一协议，详见 [鱼鱼传话设计](docs/fish-messenger.md)

**可扩展**

角色、语言、饰品都是独立资源包，加内容不用改代码。

### 安装运行

从 [GitHub Releases](https://github.com/Kinley1212/blobfish-desktop-pet/releases/latest) 下载与 Mac 芯片匹配的原生安装包：

```bash
BlobfishNative-X.Y.Z-macOS-arm64.zip  # Apple Silicon
BlobfishNative-X.Y.Z-macOS-x64.zip    # Intel
```

右键鱼本体、或点击菜单栏的 🐟 打开设置。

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

更新器会在应用内完成下载和校验，再直接启动受约束的后台安装助手，不会打开终端。若当前应用目录不可写（例如普通账户使用系统“应用程序”目录，或应用正在 macOS 隔离路径中运行），新版会自动安装到当前用户的 `~/Applications` 文件夹，不要求管理员权限；旧版会保留。

发布 `vX.Y.Z` 时，Release assets 至少要上传当前 Mac 自动安装需要的完整安装包：

```text
BlobfishNative-X.Y.Z-macOS-arm64.zip
BlobfishNative-X.Y.Z-macOS-x64.zip
blobfish-native-latest.json
```

推送与 `Info.plist` 版本一致的 `vX.Y.Z` tag 后，`.github/workflows/release.yml` 会分别构建 arm64 / x86_64、做 ad-hoc 签名、生成 `blobfish-native-latest.json` 并发布正式 Release。Release 资产文件名保持纯英文/ASCII；应用会读取这份清单以选择架构并校验 SHA-256。Release 缺少对应 zip 或清单校验信息时，设置页会提示没有适用于这台 Mac 的完整安装包。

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

A native macOS desktop pet built with Swift, AppKit and SwiftUI. It lives in a transparent always-on-top window, stays out of the Dock, swims along the edge of your screen, reminds you when to eat and log off, and shows task cards while Codex or Claude Code is working. The Electron 1.4.5 source remains in the repository as the legacy compatibility and resource toolchain.

### Features

**Interaction**

- Click it and it squashes and cries; drag it anywhere; fling it and it carries momentum and bounces off the screen edges
- It stops swimming while your cursor rests on it, and blushes and talks when you stroke it back and forth — the longer you keep going, the more it gives in
- Swims either horizontally along the bottom or vertically along an edge

**Optional AI companion chat**

- Reply directly beneath the desktop pet, using collapsible choices or typed messages, with gentle motion and expressive feedback
- Connect a Chat Completions compatible API for generated dialogue; authored conversations and local games remain available without one
- Messages and memories retain original timestamps and timezones; local storage holds up to 300 messages and 100 notes within 3 MB including temporary writes
- Optionally share titles, last recorded states and times for up to 6 recent tasks from the past 3 days
- Configure it in Settings → Dialogue → AI chat. API keys stay in Keychain; see the [AI chat guide](docs/ai-chat-desktop.md)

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
- Wake-from-lock, low-battery and calendar reminders (calendar is off by default)
- Enable **Show AI usage** in Settings → Performance & Updates to see Codex, Claude Code and Antigravity quota, reset times and countdowns. Install and run [UsageNow](https://github.com/usagenow/usagenow/releases/latest) from Applications and enable those sources, including Claude Code’s experimental quota option.

**Extensible**

Characters, languages and accessories are all self-contained packs — adding content takes no code.

### Getting started

Download the native package matching your Mac from [GitHub Releases](https://github.com/Kinley1212/blobfish-desktop-pet/releases/latest):

```bash
BlobfishNative-X.Y.Z-macOS-arm64.zip  # Apple Silicon
BlobfishNative-X.Y.Z-macOS-x64.zip    # Intel
```

Right-click the fish, or click the 🐟 in the menu bar, to open settings.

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

The updater downloads and verifies the matching package inside the app, then launches a constrained background helper directly. It does not open Terminal; SHA-256, bundle identity, version, architecture and code-signature checks still run before the new app is promoted, and a failed launch rolls the new copy back. If the current app directory is read-only, the verified update is installed in the current user's `~/Applications` folder without requesting administrator access; the old copy is left untouched.

When publishing `vX.Y.Z`, attach at least the complete macOS packages needed by the in-app updater:

```text
BlobfishNative-X.Y.Z-macOS-arm64.zip
BlobfishNative-X.Y.Z-macOS-x64.zip
blobfish-native-latest.json
```

Push a `vX.Y.Z` tag that matches the version in `Info.plist`. `.github/workflows/release.yml` then builds arm64 and x86_64 packages, applies ad-hoc signatures, generates `blobfish-native-latest.json`, and publishes the formal Release. Keep asset filenames ASCII-only; the app reads this manifest to select the architecture and verify SHA-256. If the Release has no matching zip or digest metadata, Settings reports that no complete installer is available for this Mac.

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
