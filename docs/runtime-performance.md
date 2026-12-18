# 原生运行开销维护

## 实现与边界

- 倒计时文字仅使浮层失效，不再重建角色位图。
- 移动帧内批量提交角色变换；动画回调内合并重复位图重建和变换，在回调返回前同步完成。
- `DisplayLinkDriver` 的订阅共用一个底层 `CVDisplayLink`。最后一个订阅停止时关闭时钟；取消、重订阅和旧排队回调有隔离。
- 角色反应、完成提示、闹钟震动、闹钟出现/消失四类原有高频 Timer 改用共享刷新回调。使用单调时间计算进度，维持原有时长及更新频率上限。眨眼、双击识别、消息轮询、串门超时和其他业务计时不变。
- 任务租约及 Codex 观察快照缓存解析结果。仍每秒检查当前状态；缓存命中检查文件类型、所有者、私有权限、可读权限、inode、大小、mtime、ctime，文件读取路径保留原安全检查。
- 过期判断和问题内容校验仍在每轮执行。文件移除、过期、停用或停止监控时清理对应缓存；任务监控串行队列独占缓存。

## 内存边界

租约缓存最多 256 项，所对应源文件总大小最多 256 KiB；观察缓存最多 32 项，对应源文件总大小最多 512 KiB。超预算数据仍正常读取，只是不缓存。缓存不保留原始 Data。

这是源文件体积预算，不是 Swift 对象的实际内存或进程 RSS 上限。缓存用少量有界常驻对象减少重复读取、解析和临时分配，不能据此宣称整只鱼的常驻内存已经下降。

## 验证入口

- 进入 `native-appkit` 执行 `make test`；Node 专项为 `node --test test/native-*.test.js`。
- 重点覆盖同帧变换、位图复用、同大小文件改写、原子替换、权限撤销、符号链接/FIFO、缓存预算、任务过期与订阅取消。
- 合成缓存命中率不是整机 CPU/RSS 基准；长期运行开销需单独测量。

## 主要代码

- `native-appkit/Sources/BlobfishNative/PetView.swift`
- `native-appkit/Sources/BlobfishNative/PetPanelController.swift`
- `native-appkit/Sources/BlobfishNative/DisplayLinkDriver.swift`
- `native-appkit/Sources/BlobfishNative/PetAnimationTimeline.swift`
- `native-appkit/Sources/BlobfishNative/PrivateFileDecodeCache.swift`
- `native-appkit/Sources/BlobfishNative/TaskLeaseReader.swift`
- `native-appkit/Sources/BlobfishNative/TaskMonitor.swift`
- `native-appkit/Sources/BlobfishNative/CodexObservation.swift`
- 测试：`RenderingSelfCheck.swift`、`RuntimeOptimizationSelfCheck.swift`、`SelfCheck.swift` 和 `test/native-visit-arrival.test.js`。
