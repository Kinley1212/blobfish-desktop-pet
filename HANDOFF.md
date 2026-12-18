# 水滴鱼项目交接

整理日期：2026-10-19。本文件以本地源码和工作树为准；本轮没有联网确认最新 Release，也没有重新构建或发布。

## 当前基线

- 唯一保留的源码目录：`/Users/corwin/Desktop/水滴魚/blobfish-desktop-pet-github`。
- 分支：`codex/runtime-stability-optimization`；清理前 HEAD：`2b1bb1b`。
- 本地 macOS 产品版本：`2.9.1`，build `20902`，来源为 `native-appkit/App/Info.plist`。
- 根 `package.json` 的 `1.4.5` 是 Electron 源码线历史版本；Windows 打包脚本从原生 Info.plist 注入产品版本，不应手动混改。
- 清理前已有 45 个已跟踪文件修改及 24 个未跟踪条目，主要涉及 Windows/Electron 与运行稳定性。已有源码改动全部保留；本轮另有文档整理、旧文档删除和新文档。不要 reset、全量覆盖或把全部改动直接提交。
- 奶牛宠物方案已取消，未接入源码。

## 架构与入口

| 路径 | 用途 |
| --- | --- |
| `native-appkit/Sources/BlobfishNative/` | macOS Swift/AppKit/SwiftUI 应用 |
| `native-appkit/App/` | 版本、应用声明和图标 |
| `src/`、`src/core/` | Windows Electron 运行时及共享逻辑 |
| `src/packs/` | 角色、语言、饰品、对话和日历资源 |
| `native/`、`integrations/` | 任务事件助手、Codex 观察器和连接插件 |
| `relay/` | 鱼友加密消息中转服务源码 |
| `scripts/`、`native-appkit/scripts/`、`.github/workflows/` | 构建、打包及发布配置 |
| `test/`、原生 `*SelfCheck.swift` | Node 测试与原生自检 |
| `design/`、`resources/` | 仍需保留的设计源素材、授权信息及平台资源 |

macOS 提供桌宠、任务状态、提醒、串门/传话和 AI 聊天；Windows 本地版复用资源，但按产品边界移除串门、传话、独立角色对话与小游戏。不能把 Electron 实现当作 macOS 当前运行代码，也不能把它整目录当旧版删除。

## 重点维护边界

- `AppDelegate` 编排服务；`AppRuntime` 管理配置与资源；`PetPanelController` 处理窗口及运动；`PetView` 负责呈现；`PetSceneLayout` 协调附着 UI。
- 角色身体碰撞与任务卡、气泡、闹钟等浮层布局分开；悬停只暂停自主移动，不截断甩动惯性。
- 消息发送成功不等于串门接通，必须等待匹配接受；取消、迟到回调和超时均需核对请求身份。
- 输入框使用原生编辑器；Return 确认组字或发送，Command-Return 换行；用户内容不随界面语言转换。
- Codex 问题面板只读展示，不自动答题或审批；自动审核不能冒充人工确认。不擅自重启 Codex。
- AI 聊天的密钥使用 Keychain；本地记忆并不意味着离线推理，选入的内容会发送给用户配置的接口。相关预算与取消规则见专题文档。
- macOS 沿用 ad-hoc 签名，不能描述为 Developer ID 签名或已公证；Windows 包未签名，SHA-256 校验不等于验证发布者。
- 用户设置、聊天、任务状态和身份位于应用数据目录及 Keychain；本轮未读取或清理实际运行数据。

## 构建与验证

- Node.js 要求 `>=22.12.0`；首次需要 Electron 依赖时，在仓库根执行 `npm ci`。
- Node 测试：`npm test`；原生专项：`node --test test/native-*.test.js`。
- 原生自检：进入 `native-appkit` 执行 `make test`（会重新生成编译缓存）。
- 原生打包：`make archive ARCH=arm64` 或 `make archive ARCH=x86_64`。
- Windows x64 主机打包：`npm ci`、`npm test`、`npm run package:win:x64`。
- 本轮只做清理与文档整理，不重跑全量测试或构建。旧文档里的通过数量不能当作当前工作树的测试结果。
- Windows CI、EXE 真机/GUI 验收仍无本轮确认；Codex 真实会话时序、多屏、输入法、双机串门及模型语气需要相应现场验证。
- 未明确要求时不提交、推送、打标签、发布或替换桌面应用；保留当前分支和远程配置。

## 文档入口

- [维护决策](docs/project-knowledge.md)
- [本地 2.9.1 版本说明](docs/release-2.9.1.md)
- [Windows 边界](docs/windows-local.md)
- [AI 聊天与记忆](docs/ai-chat-desktop.md)
- [任务集成](docs/agent-integrations.md) / [Codex 观察器](docs/codex-observer.md)
- [界面与台词语言](docs/localization.md) / [场景彩蛋](docs/calendar-easter-eggs.md)
- [运行性能](docs/runtime-performance.md)
- [串门呈现](docs/visit-call-arrival.md) / [鱼友传话](docs/fish-messenger.md)
- [形象包](docs/character-packs.md) / [语言包](docs/language-packs.md)

## 本次清理范围

已移除早期 `blobfish-desktop-pet` 副本、`app-backups`、所有 `desktop-backup-*`、旧 ZIP/更新清单、`native/build`、`native-appkit/.build`、Finder 元数据和旧版本发布说明。旧交接及专题记录中的有效维护知识整理到本文件和上述专题文档；过期安装、回退路径与历史测试快照不再作为当前交接。

保留 Git 元数据（含版本历史）、当前全部源码/测试/资源/配置及已有未提交工作。历史二进制备份已删除，不能再按旧路径回退；需要时从源码重建。桌面上项目目录以外的已安装应用、Application Support 数据和 Keychain 未修改。

## 本轮清理验证

- 清理前后保留的 3,095 个文件 SHA-256 全部一致，覆盖现有源码、未提交源码与 Git 元数据。
- 38 个清理目标均已移除；工作区从 1,779.1 MiB 降至约 22.0 MiB，释放约 1,757.1 MiB。
- 更新文档中的本地链接检查通过，`git diff --check` 通过。
- 未运行应用测试或重新构建；清理不代表运行功能已经重新验收。
