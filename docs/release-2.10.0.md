# 水滴鱼 2.10.0

- 新增 Codex、Claude Code、Antigravity 的 AI 用量面板，沿用 CPU／内存面板样式。
- 显示剩余额度、额度周期、重置日期和倒计时。重置时间到达后显示等待刷新；过期数据有状态标记。
- 在「设置 → 性能与更新」开启「显示 AI 用量」。需要将 [UsageNow](https://github.com/usagenow/usagenow/releases/latest) 1.2 或以上安装在「应用程序」并运行，启用三个对应来源。Claude Code 额度查询需在 UsageNow 中单独开启。
- 水滴鱼每 30 秒读取 UsageNow 的只读本地快照。当前真实账号数据尚待验收。

## macOS 下载

- [Apple Silicon](https://github.com/Kinley1212/blobfish-desktop-pet/releases/download/v2.10.0/BlobfishNative-2.10.0-macOS-arm64.zip)
- [Intel](https://github.com/Kinley1212/blobfish-desktop-pet/releases/download/v2.10.0/BlobfishNative-2.10.0-macOS-x64.zip)

支持 macOS 13 及以上。应用采用 ad-hoc 签名，未经 Apple 公证。AI 用量功能还需要满足 UsageNow 本身的系统要求。
