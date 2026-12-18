# 水滴鱼项目经验与维护决策

整理日期：2026-10-19
当前本地源码基线：`v2.9.1`（本轮未联网核验发布状态）
当前开发分支：`codex/runtime-stability-optimization`

当前目录、清理范围与验证状态见 [项目交接](../HANDOFF.md)。旧记录中的测试结果仅代表当时验证。

本文只记录已经从代码、测试或人工验证中确认的事实、约束和决策。尚未验证的猜测不得写成结论；每轮维护结束前应同步更新本文。

## 1. 维护规则

- macOS 正式产品是 Swift/AppKit 原生应用，主代码位于 `native-appkit/Sources/BlobfishNative`。
- Electron 实现同时承担 Windows x64 本地版运行时及共享资源／兼容逻辑，已不只是旧版参考；不能在未核对 Windows 引用关系时整目录删除。
- 修改必须从最新 `main` 建立 `codex/...` 分支，通过小步提交保留回滚点。
- 不用隐藏 UI、吞异常、写死结果或关闭校验来掩盖底层问题。
- 私钥、Token、证书和建箱密语不得写入仓库、日志或本文。
- 任何视觉检查、浏览器操作、耗时完整构建或非必要全量测试，开始前需取得维护者许可；一般修改授权不等于视觉检查授权。未获明确批准时只做源码、结构与自动化验证。

## 2. 角色与内容约束

### 水滴鱼

- 性格是委屈、疲惫、认命、轻微抱怨并偶尔关心。
- 台词通常较短，以「。」「……」收尾；避免过度卖萌、客服口吻、连续惊叹号及空泛鼓励。
- 常用深海、游不动、躺平、鱼鳍发酸等意象。
- 权威文字规范：`src/packs/languages/blobfish-zh-TW/style.json`。

### 小草团

- 项目正式名称是「小草团」。
- 性格是木讷、慢半拍、冷幽默、略委屈并偶尔关心。
- 使用风、根、叶、扎根、长大和开花等植物意象。
- 权威文字规范：`src/packs/languages/grass-buddy-zh-CN/style.json`。

### 语言包扩充

- 原始台词文件保持逐字不动；大批新增内容放在 `additions/state-variants.json`，并由各语言包 manifest 显式挂载，便于回退、统计与审查。
- 四个内建语言包目前覆盖同一组 71 个运行事件：水滴鱼繁中／英文分别为 381／201 条，小草团简中／英文分别为 398／210 条。
- 中英文同角色的新增台词须保持逐事件数量对齐；不同角色可以因既有内容差异而使用不同新增总数。
- 新台词只能使用 PhraseEngine 已支持、且事件调用方实际提供的上下文与条件。当前白名单为 `requires`、`batteryEquals`、`activeCountMin`、`remainingMin`、`remainingEquals`、`durationMinSeconds`、`lockedMinSeconds`、`clickCountMin`、`provider`、`weekdays`、`hourMin`、`hourMax`。

### 角色表情兼容性

- 水滴鱼继续使用 31 个外挂 face accessory；小草团只使用 `calm / happy / worried` 三个内嵌原生表情，不再叠加水滴鱼眼睛与脸部色块。
- 角色 manifest 的可选 `expressions` 声明原生表情模式、默认 face ID 与语义映射；face accessory 的可选 `characterPackIds` / `nativeExpression` 声明可用角色及其内嵌表情名称。旧 manifest 缺少这些字段时维持原有行为。
- 设置、临时台词表情、状态外观、对话硬编码表情与串门访客都必须先经角色兼容解析。旧水滴鱼 face ID 在小草团上只映射到三态，不兼容资源不得进入渲染层。
- 小草团三态直接切换角色 SVG 内标记了 `data-native-expression` 的脸部节点；catalog 中的 `face-grass-*` SVG 只提供完整 pack 资源契约，运行时不可再把它当普通 overlay 重复绘制。

## 3. 运动与屏幕边界

- `PetPanelController` 当前同时负责窗口、运动、拖动、惯性、边界、串门及部分展示状态，职责过多。
- 串门不再为移动模型添加独立暂停状态；访客鱼跟随主鱼的自动游动、拖动和惯性。
- 边界碰撞现在使用自己与访客鱼身体的联合移动区域；任务卡、气泡、性能面板等附着 UI 不参与物理碰撞。
- 主窗口现在是 `340×165` 的 artwork panel，只承载自己与访客角色；拖动、fling、自动上下/左右游动及四边碰撞继续只使用角色 artwork 的联合边界。
- 附着 UI 使用独立 overlay panel；它从编队当前所在 `NSScreen.visibleFrame` 计算完全在屏幕内、最大 `800×600` 的 scene canvas，再把角色屏幕坐标转换成 panel-local 坐标。角色位于任意屏幕精确边缘时都可向屏幕内部换位，不再受旧 `340×300` local canvas 限制，也避免在 4K 屏幕上重绘整块 visibleFrame。
- Windows Electron 版采用三窗口职责分离：pet BrowserWindow 只承载角色身体和物理运动，永久鼠标穿透的 scene BrowserWindow 承载任务、倒数、闹钟道具、普通台词和性能面板，紧凑 alert BrowserWindow 只承接稍后提醒／关闭操作；`src/core/pet-scene-layout.js` 是统一布局入口。附着 UI 不得重新扩大角色碰撞范围，也不得为可交互卡片临时解锁整块 scene window。
- Windows 的 hover 判定由主进程按 pet window 的真实屏幕矩形探测光标，不能依赖 `setIgnoreMouseEvents(..., { forward: true })`。hover 只影响自主游动；fling 期间经过鼠标仍要保持惯性和边界反弹。
- overlay panel 默认忽略鼠标，只在指针逐项命中未读角标、可点击消息气泡或闹钟按钮时接收事件；禁止用多个控件的外接矩形命中，否则透明间隙会形成 invisible wall。
- 靠近屏幕边缘时，附着 UI 应翻侧、压缩或换位，不能通过移动角色来迁就附着 UI。
- 拖动、fling、自动游动和屏幕碰撞必须由同一个运动状态模型控制，避免多份基线和坐标互相覆盖。
- hover、菜单、互动或拖动暂停时，角色的 `bobElapsed` 相位应冻结，显示振幅在约 0.2 秒内平滑收敛到静止位；恢复时平滑放大并从冻结相位续播。该过渡只改变 artwork layer，不得改写 panel origin、惯性速度或边界基线。
- hover 只暂停自主游动；当 `flingVelocity` 仍有效时，角色经过鼠标不得暂停，惯性衰减和边界反弹必须继续。菜单、明确互动和重新拖动仍有更高暂停优先级，使用户可以主动截停甩动中的角色。
- 移动热路径复用由 `NSApplication.didChangeScreenParametersNotification` 更新的 visible-frame 快照；角色原点未改变时不得重复同步 scene overlay。fling 的位移与衰减统一把单帧 elapsed 限制在 `0...0.05`，避免主线程卡顿或唤醒后瞬移到边界。

## 4. 桌面显示模块

- `PetSceneLayoutCoordinator.layout` 是 scene overlay 的单一几何入口；timer、牵手状态、闹钟卡、任务堆栈、主人台词、双方消息气泡和性能面板必须一次性计算并共享 occupied 集合，绘制函数不得再自行决定位置。
- 倒数牌与牵手状态组成同一个水平 status group，中间保留固定间距；旧 `timer y=1` / `visit y=2` 重叠坐标已废弃。
- 闹钟提醒不再通过隐藏任务卡规避重叠；两者都交由统一 scene layout 放置。消息气泡在换到角色下方或侧面时，尾巴方向也必须随相对位置改变。
- 性能面板旧实现按整个 `340×300` 画布计算，曾导致离角色过远或与放大角色相交；禁止恢复这套定位方式。
- 单屏选择以角色与访客编队在各 `visibleFrame` 中的相交面积为准；没有相交时选最近屏幕。overlay scene canvas 围绕编队并被所选 `visibleFrame` 完整夹住，最大为 `800×600`；小屏幕则使用完整可见区。
- 物理限制：若可见区域小到所有启用卡片的总面积与尺寸本身无法无重叠容纳，任何布局都无法同时保证完整显示与零重叠；当前回归保证 `800×600` 及以上常规可见区域的四边组合。此时应新增明确的折叠/分页产品规则，不能用移动角色或静默裁切伪装解决。
- 性能面板已改为以角色边界为锚点，默认间距 6 pt；设置中的距离范围为 2–28 pt，串门时会评估与访客鱼的重叠并自动换侧。
- 建议显示层级：角色与饰品、鱼别气泡、任务/闹钟提醒、性能/牵手状态、未读与可点击控件。
- 好友消息使用独立气泡堆栈，不与普通角色台词的 `SpeechQueue` 共用替换规则。
- 好友气泡按说话者分别保留最新三条，owner 与 visitor 总计最多六条；新消息靠近各自说话者，旧消息上移并按各自新旧层级透明，最后 1 秒平滑淡出，每条消息有独立到期时间。
- 串门时，对方消息由访客鱼显示，自己发出的正文由自己的鱼显示。
- 好友气泡的 speaking presentation 与气泡停留时间必须解耦：owner / visitor 各自使用 token 和 1.2–4.0 秒短计时，旧 timer 不得清掉新状态，speaking 只叠加视觉 transform，不改写 idle / roam / working / waiting 的基础运动状态。

## 5. 鱼鱼传话与串门

- 身份私钥、收件权限和好友资料保存在 Keychain；不得改为普通明文配置。
- macOS `SecItem` 若未指定 `kSecUseDataProtectionKeychain`，默认仍使用 file-based Keychain；它按创建应用的代码签名 designated requirement 建立 ACL。ad-hoc 签名的 DR 绑定每次构建的 cdhash，因此重建后会被当作新应用并要求电脑密码。
- 启动时的身份读取必须使用 `LAContext.interactionNotAllowed = true`；若需授权，状态记为 `authorizationRequired`，不得自动弹窗、删除 item 或误建新身份。只有用户在设置页明确点击「授权读取现有身份」才允许交互式读取。
- 身份状态区分 `notConfigured / available / authorizationRequired / locked / corrupt / unavailable`。只有真正 `notConfigured` 可建立新身份；取消授权或钥匙串暂不可用时必须保留旧 item。
- 旧 ad-hoc `profile-v1` 无法安全静默交给正式签名版；未来迁移到 data-protection Keychain v2 时必须按「明确授权读旧项→验证→写新项→读回比对→最后删除旧项」交易执行，任一步失败都保留旧项。
- 设置页可以提供安全导入、有效性和指纹状态，但不默认展示私钥原文。重建身份必须二次确认。
- `FishMessengerService.poll()` 已加单飞保护，并依据本机历史中的 message ID 去重。
- 新收到的有效消息只有在本地历史保存成功后才向中转站确认；保存失败时回滚内存状态并保留远程投递，下轮重试。
- 未知发件人或鉴权失败的信封会失败关闭、上报错误并加入确认列表，避免中转站无限重投。
- 消息历史在运行内存和落盘时均限制为最新 500 条。
- 加密信封的 ChaChaPoly combined data 在发送与接收两端统一限制为 4096 bytes；发送端不得生成对方必然拒收的过大 presence。Keychain profile 读写统一限制为 256 KiB，鱼友历史读写统一限制为 4 MiB，所有 save 必须先做与 load 相同的大小检查。
- 消息历史只允许读写当前用户所有、权限不宽于 `0600` 的普通文件；不安全或损坏的文件不得静默当成空历史。
- `createProfile`、`addContact`、发送、收取及已读变更会通知观察者，已打开的聊天 UI 可及时刷新。
- Messenger 在身份尚未建立时会保留 `start` 意图；身份创建成功后自动建立唯一轮询 Timer，不需要重启应用。
- `addContact` 必须拒绝与本机身份公钥相同的鱼鱼码，不允许把自己加为好友。
- 串门状态变更必须先检查 `blocked`、`muted` 和 `visitsEnabled`，不能先改变状态再由 UI 忽略。
- 配对、中转站、建箱密语、身份状态及鱼鱼码迁入设置页；右键菜单只保留「发消息…」和「历史消息」两个运行入口，不放身份或密钥设置。
- 历史窗口按联系人分组，收到消息靠左、发出消息靠右；2026-09-08 用户要求恢复底部文字发送，草稿按联系人隔离，成功只清除对应且未更改的草稿，切换联系人重新建立编辑器避免组合文字串入其他好友。历史与独立传话框共用 FishComposeEditor：Enter 寄出、Command + Return 换行，保留超限／封锁／重复发送保护。
- 未读邮箱按最新未读消息定位联系人，桌面好友气泡用自带的 `contactID` 定位；历史窗口只在处于 key 状态时标记当前联系人已读。
- 发消息与历史窗口使用创建时即带 `.nonactivatingPanel` 的 `FishMessagePanel`，允许 key、禁止成为 main，配置 `.canJoinAllSpaces / .fullScreenAuxiliary`，不在显示入口调用整应用 `NSApp.activate`。只改传话相关窗口，不全局修改其他窗口行为。全屏不跳桌面的实际系统表现仍需获批后现场验收。
- 发消息面板位置依附主鱼的 screen-space 角色边界；串门编队只参与避让和选屏，不进入角色的移动碰撞范围。窗口使用当前 `NSScreen.visibleFrame` 在上、下、右、左候选位中放置，支持负坐标与不同高度的多屏幕。
- 传话框极小优先：默认内容区 240×132 pt（标题栏另计），淡粉便笺保留收件人、多行正文、状态与寄出。2026-09-08 用户明确要求三个快捷互动与串门直接显示，现采用顶部 22×22 pt 小图标、2 pt 间距，不能再收进更多菜单。有来信时内容区 240×178 pt，来信固定高度滚动；FishComposeLayout 统一视图与 NSPanel 尺寸。详细取舍见 docs/message-station.md。
- 信纸使用 FishComposeEditor / FishComposeTextView 原生多行编辑器；回车和数字键盘 Enter 在 keyDown 处理发送，Command + Return 同时处理 performKeyEquivalent 以插入换行；不再为发送按钮注册全窗口回车快捷键。组合文字存在时交回系统输入法，长按回车的重复事件不重复发送；正文委托同步草稿，外部更新不能重置正在组合的文字。发送前仍检查 NSTextView.hasMarkedText，隐藏／非 key 面板不标记来信已读，旧请求不得清空新草稿。
- 双击主鱼打开发消息窗口；单击反应延后到系统双击间隔确认后执行，第二次点击或累计移动达到 4 pt 会取消待执行的单击。消息气泡和未读邮箱仍只打开历史消息，不能改成发送入口。
- 发消息窗口隐藏时不得执行逐帧跟随计算；首次显示前先按最新 scene anchor 定位，可见期间才随游动、拖动及跨屏持续更新。
- 聊天窗口只在窗口处于 key 状态时标记当前联系人已读；不可因为窗口在后台存在就清掉未读。
- 独立发消息窗口只捕获、显示并标记当前收件人的未读消息；切换收件人时必须重新建立该联系人自己的未读快照，其他联系人的角标不可被清除。
- 发送过程中切换联系人或修改输入后，旧请求成功回调不得清空新草稿；只有联系人和原草稿都未变时才清空。
- 消息正文上限是 1,000 UTF-8 字节；聊天 UI 需显示超限字节数并禁止发送，不能只在加密层返回模糊错误。
- 已打开的聊天窗口必须在设置应用后更新 locale 和窗口标题，不能固定在首次创建时的语言。
- 消息停留时长存在 `FishFriendPreferences.messageDisplaySeconds`，旧 JSON 缺少字段时有效默认值为 20 秒。
- 限制：发送是「远程投递成功后记本地历史」；如果投递已成功而本地写盘失败，服务会显式报错，但无法原子撤回已投递的消息。若要完全解决需引入持久化 outbox 与投递状态协议，不应用自动重发掩盖。
- `send()` 返回真实的 `FishMessageRecord` 与 `historyPersisted`；桌面气泡必须沿用正式 message ID。远程已送达但本地历史失败时，UI 明确提示不要重发，不得把它当成纯网络失败。

## 6. 设置与右键菜单

- 设置窗口默认 `820×600`、最小 `760×540`；内容区和角色预览同步缩小，页面与卡片使用统一的紧凑间距。
- 设置窗口继承系统 Aqua / Dark Aqua 外观；根背景、侧栏、底栏、卡片、预览、未选中填色与分隔线必须使用 AppKit 语义色或系统 Material，不能把固定白／黑背景与动态 `primary / secondary` 文字混用。选中态白字配强调色属于明确的高对比状态，可保留。
- 最终密度、截断和键盘焦点顺序仍需通过人工视觉检查确认。
- 消息历史从设置页移出；设置只保留账户、安全、配对、停留时间、声音和串门权限。
- 设置窗口从隐藏状态重新打开时会刷新配置、时钟和 Messenger 草稿；窗口已经可见时再次唤起不得覆盖未保存编辑。
- 右键快捷开关修改游动、性能面板或开机启动后，只合并这四个字段到已打开的设置草稿；其他未保存编辑必须保留。
- Messenger 的后台状态观察只刷新联系人、身份和鱼鱼码等运行状态，不能覆盖正在编辑的名称与偏好草稿。
- 鱼鱼状态由右键菜单控制，不属于设置页偏好草稿；保存鱼友偏好前必须合并 service 中最新的 `currentStatus`，避免旧设置窗口把刚切换的状态覆盖回去。
- 整合状态检查以 provider 的 busy 集合去重；设置 ViewModel 初始化不得与首次显示各启动一轮相同 CLI，重复点击连接也不得并发启动同一 provider 操作。
- 设置窗口仅在可见期间每秒刷新「计时快照」，用于更新倒数、暂停、响铃等即时状态，关闭时必须取消，避免隐藏窗口持续唤醒。声音/外观等未保存草稿必须与快照分离，刷新不得整份覆盖用户编辑。
- Windows 专用平台文案必须在通用 i18n、角色文案和配置渲染之后重新应用。`applyUiLocale`、角色 copy 与 `renderConfig` 都可能覆盖相同节点，不能只在初始化时调用一次 `applyPlatformCopy()`；新增平台文案时要在这些渲染末尾保持重入顺序。
- 性能面板的左右、垂直位置和与角色距离都写入 `AppConfig.performance`；新增字段必须通过默认配置合并兼容旧 `settings.json`。
- 建立鱼鱼身份会先在本地检查名称、HTTPS 中转地址和 16–256 字符设置密钥，再用真实建箱请求验证中转；设置密钥提交成功后立即清空。
- Messenger 偏好保存失败必须抛回设置页，设置页不得在服务回滚后继续显示「已保存」。
- 开机启动是跨系统注册与 `settings.json` 的两阶段操作：先更新系统，再保存配置；配置保存失败时必须回滚系统注册。
- 私钥不进入 SwiftUI 状态；身份有效性通过 Keychain 已加载资料和可生成鱼鱼码来确认。
- 鱼鱼码包含投递权限，设置页默认只能把「前 10 字符 + 省略号 + 后 6 字符」安全摘要放进 View/Accessibility tree；只有用户明确点击「显示完整鱼鱼码」后才展示全文，复制仍保持为独立明确动作。
- 鱼鱼码过短时摘要必须完全遮蔽，不能因首尾截取重叠而泄露全文；无可用码时不渲染码值。身份码改变或设置窗口从隐藏状态重新打开时必须恢复隐藏。
- 右键菜单已移除任务状态、Codex 与 Claude 长标题；「历史消息」使用紧凑的未读数字，「发消息…」不显示任务或会话状态。
- 配对、私钥、性能及开机启动等设置项不应占用右键菜单。

## 7. 闹钟与快速计时

- 四个内建闹钟 ID 保持为 `alarm-clock`、`alarm-clock-seafoam`、`alarm-clock-honey`、`alarm-clock-plum-night`；形象分别是珊瑚抱珍珠、扇贝海泡、蜂蜜方糖与月光水母，不能再用同一双铃轮廓只换色。旧时钟状态缺少 `alarmAccessoryID` 时安全回落到 `alarm-clock`。
- 闹钟与消息提示的可见图形使用柔和分层填色，不使用 `stroke`；运行时 SVG 与 `design/vi-assets` 设计源保持逐字一致。这是结构规则，最终美观仍需另行取得人工视觉检查批准。
- 重做素材必须保留既有 ID、slot、anchor、`viewBox="0 0 100 100"` 及 `alarm-clock-shaker` 响铃动画 class，避免外观更新破坏设置与动画。
- 闹钟位置以角色画面中心为 `(0, 0)`，配置范围为水平 `-240...240`、垂直 `-180...180`；运行时再按实际 PetView 画布与钟尺寸夹在可见边界内，因此可以移动到尽可能靠近四边而不会丢出窗口。普通饰品仍限制在 `-30...30`。
- 闹钟只允许 `size` 等比例缩放，解析器强制 `width = 1`、`height = 1`，捏鱼页不得显示宽度/高度滑杆；原生与共享 Electron 正规化及中心原点变换必须一致。
- 闹钟样式选择与位置调节都在「角色与动作 → 饰品」中；样式通过 ClockService 立即安全保存，位置/大小仍按角色和样式写入主设置草稿并随「应用」保存。捏鱼预览必须使用真实选中的闹钟 ID。
- 右键「闹钟与计时器…」打开独立 `ClockQuickWindowController`，与桌面鱼、右键快速计时及完整设置共用唯一 ClockService；快捷窗不得创建第二份状态或打开大型设置窗口。
- 快捷闹钟窗口与设置页一样使用系统语义背景、卡片色、分隔线和 Material，不得把固定浅色 surface 与 Dark Aqua 动态文字混用。
- 未读提示不再使用红色胶囊。四个既有 ID 现分别是海葵举旗邮箱、月贝封信、鳐鱼飞信与海瓶漂流信；默认仍为 `message-mailbox`，数字直接印在邮旗、封印或信纸等物件内部。
- 消息素材重做时必须保留 `PetView.unreadCountRect` 的四个数字承载区与既有文字颜色契约；否则即使 SVG 本身合法，运行时未读数字仍可能落到错误位置或失去对比。
- 正式闹钟只要存在启用项便会让角色持钟。
- 快速计时剩余时间 `<= 15 分钟` 时持钟，超过 15 分钟不持钟；暂停、恢复、延长、取消及到期都必须重新计算。
- 当前四款闹钟与四款消息素材均为项目从零绘制的 CC0-1.0 SVG，不含 Apple 或第三方图形路径；来源与授权声明保存在各 pack 的 `SOURCE.md` 及 `design/vi-assets/LICENSE.md`。
- 所有闹钟、计时和稍后提醒变更使用「复制状态→写盘→提交内存」的交易顺序；写盘失败时内存状态不得假成已修改。
- 右键计时器子菜单在建立状态菜单时只创建一次；每秒 clock tick 只更新剩余时间、暂停／继续及本地化标题，不得反复分配整组 `NSMenu` / `NSMenuItem`。
- 到点轮询只有在 ringing 状态保存成功后才发出声音和台词；保存失败时保留未到点状态重试，且同一失败周期只报错一次。
- `clock-state.json` 不安全或损坏时会延后上报，不再静默当成空闹钟列表。

## 8. 长时间运行与回滚

- `CalendarService`、`RoutineService` 和 `TaskMonitor` 必须具备幂等 `start`；`stop` 通过 run generation 使旧权限回调、电池轮询和后台任务结果失效。
- TaskMonitor 必须在进入后台队列前快照 provider 集合和标题隐私开关，不可在主线程修改 `Set` 时从后台同步读取。
- TaskMonitor 对相同的 `TaskSnapshot` 只交付一次；没有启用 provider 时直接返回 idle，不读取 lease 目录。每次重新 `start` 必须重置去重器，确保新的观察周期仍会交付首个状态；连续相同的读取错误只记录一次，成功恢复后才允许再次报告。
- 任何活动任务都阻止 idle chatter；任务是否允许角色继续游动由 `roamWhenTasks` 独立决定，不能再用 movement pause 间接推导台词 gate。
- 内存保护退出必须尊重活动任务、设置窗口、快捷时钟、正在响铃的提醒和更新安装。Electron `MemoryGuard` 的普通持续阈值与 emergency 阈值使用同一组 blockers；blocker 解除后若压力仍在才允许退出。
- PerformanceMonitor 使用 `disabled / memoryOnly / full` 三态策略：性能面板与自动退出都关闭时不建立 Timer；只开自动退出时仅读取 app memory；只有性能面板开启时才采集完整系统与进程 CPU/RAM。面板必须同时显示 app CPU、app RAM 百分比和 app RAM MB，不能用系统 RAM 百分比替代 `appMemoryPercent`。
- 日历 upcoming 阈值统一为 15 分钟，busy-day 计数阈值统一为 6 个非全天事件；Swift EventKit 与 Electron calendar helper 路径的阈值常量必须保持一致。
- Electron ClockService 每次 reconcile 仍更新内存中的 `lastReconciledAtMs` 并发出 change，但只有闹钟、计时器、提醒或偏好等语义状态变化才写盘；单纯时间戳推进和 no-op 偏好更新不得形成固定频率磁盘写入。
- 作息与日历提醒的去重键使用 FIFO 有界历史；达到容量时只淘汰最旧键，不能 `removeAll` 导致当前提醒在 30–60 秒内重复。
- 整合插件与原生更新共用可恢复目录替换；新目录安装失败时恢复 backup，若恢复也失败必须显式报告双重失败。2026-09-08 更新后退出卡住的采样与修复记录见 docs/update-termination.md：串门收尾在调用 NSApp.terminate 前执行、独立 3 秒期限；applicationShouldTerminate 直接 terminateNow，重启助手等待旧 PID 退出后才打开新版。菜单栏使用透明原色粉鱼 SVG，禁止 emoji 或不透明底板。
- 更新安装失败时清理 `.installing` 临时应用；成功后 backup 清理失败刻意保留隐藏备份，因新版已在目标位置，不虚报「安装失败」。
- 版本比较支持 SemVer prerelease；正式 `2.3.0` 高于 `2.3.0-beta.1`，不可把无法解析的当前版本当成「已是最新」。
- 限制：外部 CLI 市场/插件命令可能在后续命令失败前已修改第三方工具状态；当前只能保证本地 managed integration 目录回滚，完整外部回滚需要 Codex/Claude CLI 提供可靠的反向操作。
- 更新器的 `ditto` / `codesign` 与作息服务的 `pmset` 统一经有界进程执行器运行；不需要输出的命令写入 null device，需要输出时必须并发排空 Pipe。超时后先 TERM、再 KILL，不能让安装或电池轮询永久等待。
- 限制：IntegrationManager 仍有自己的命令执行器；进程结束后读取线程的等待尚未统一到有界执行器，后续应合并实现并保留 stderr 摘要。

## 9. 测试重点

- Messenger：单飞轮询、重复 ID 去重、未知信封处理、内存记录上限及状态通知。
- Messenger 边界：普通加密往返、超过 4096-byte combined data 的发送拒绝、Vault／历史 save 与 load 大小上限一致，以及 A/B 两个联系人的未读互不清除。
- 串门：关闭、静音、封锁；水平/垂直游动、拖动、fling、fling 穿过鼠标及四边碰撞。
- 多屏：屏幕接缝、拔除屏幕、不同角色尺寸和 `0.65...1.5` 缩放。
- 布局：任务卡、性能面板、牵手栏、1–3 条双方气泡、闹钟和倒数的组合不重叠。
- 场景边缘：至少覆盖角色位于 visibleFrame 上、下、左、右精确边缘，timer+visit 并存、串门 companion、跨屏 local 坐标，以及透明控件间隙不拦截鼠标。
- 计时：`900001ms` 不持钟、`900000ms` 持钟，并覆盖暂停、恢复和延长跨阈值。
- 设置：旧窗口草稿不得覆盖右键菜单后的新值；倒数需要持续刷新；语义表面色需在 Aqua / Dark Aqua 下解析为不同颜色，源码回归不得重新加入固定白／黑设置表面。
- 设置安全：鱼鱼码默认摘要不得等于全文；覆盖空码、短码、明确 reveal、身份改变和窗口重开后的隐藏恢复。
- 互动：未读角标可命中，并能打开正确联系人会话和标记已读。
- 快捷传话：覆盖单击、双击、4 pt 拖动阈值、首次显示前定位、四边候选位、负坐标和异高多屏幕；隐藏的发消息窗口不得接收逐帧重定位。
- 持久化：时钟回滚、到点保存失败不提醒、Messenger 未落盘不确认、不安全状态文件拒绝。
- 生命周期：身份延后创建后启动轮询、重复 start 不重复 Timer、stop 后旧回调不回流。
- 常驻性能：关闭功能时 PerformanceMonitor 不排程、auto-quit-only 不读取系统指标、相同任务快照不触发 UI 更新、静止角色不逐帧同步 overlay。
- 活动 gate：任一 active task 阻止 idle chatter，并同时覆盖普通／emergency 内存退出；设置、快捷时钟、响铃和更新安装 blockers 也需逐项覆盖。
- 日历与性能：验证 `15 分钟 / 6 事件` 边界、app CPU、app RAM 百分比与 MB，以及物理内存不可用时的安全占位。
- 子进程：覆盖超过 Pipe 容量的输出仍可完成，以及挂起命令会在 deadline 后终止。
- 回滚：目录替换失败恢复 backup 并清理 temporary，开机启动配置保存失败回滚系统注册。
- 视觉资源静态验证：闹钟／消息 SVG 可解析、无主动内容与外部引用、无可见描边、设计源和运行时逐字一致；这些检查不能替代人工视觉 QA。
- 语言：四包事件集合一致，中英文同角色新增事件计数对齐，原始台词保持逐字不动，条件只使用共享白名单。
- 表情：小草团只列出三个原生 face，水滴鱼不列出 `face-grass-*`；旧 face 语义映射、默认 calm、状态／对话／串门兼容解析及原生 SVG 节点切换都需回归。

## 10. 当前发布限制

- 本地开发包仍允许 ad-hoc 签名，但启动 Keychain 探测禁止交互，因此不会自动弹出电脑密码；这种构建不能验证更新后的稳定身份。
- 项目明确不购买 Apple Developer ID；正式 tag 与本地包都使用 ad-hoc 签名，不做 notarization，也不依赖 Apple/GitHub 签名 secrets。Release 页面和 README 必须如实标示这一点。
- GitHub Actions 必须分别构建 arm64/x64、验证准确架构并确认签名类型为 `adhoc`；不能把 ad-hoc 包描述成 Developer ID 或已公证安装包。
- ad-hoc 身份无法保证跨版本稳定；私钥读取只允许在用户明确点击解锁后发生，首次解锁或身份变化时仍可能出现系统授权。
- macOS 首次打开可能要求用户在“系统设置 → 隐私与安全性”中明确允许；项目不得自动执行 `xattr`、关闭 Gatekeeper、绕过完整性校验或降低更新校验。
- 一键更新依赖与芯片匹配的完整 ZIP、正确 SHA-256 和更新清单。

## 11. Windows 本地版

- Windows 产品边界是「纯本地桌宠」：移除串门、鱼鱼传话、鱼鱼码／私钥／消息历史、独立角色对话、聊天邀请和小游戏；普通角色台词、点击／抚摸反应与任务状态气泡必须保留。「不要对话」不能实现成完全禁用语言包或气泡。
- `src/core/product-profile.js` 是运行时和打包的共同边界。Windows preload 不暴露聊天 API，主进程不注册聊天 IPC／邀请 Timer，打包还排除专用对话代码、对话包、小游戏与消息提示饰品；不能只隐藏菜单入口后仍把功能代码打进包。
- sandboxed preload 只能使用 Electron 提供的受限 `require`；平台 gate 必须保持自包含，不能为了读取 product profile 在 preload 中 `require('./core/...')`。
- Windows 托盘必须使用真实 ICO；空 `nativeImage` 加菜单栏文字只适用于 macOS，在 Windows 会产生不可发现的托盘入口。左键托盘打开设置，右键保留快捷菜单。
- 电池通过 PowerShell CIM `Win32_Battery` 读取；没有电池时返回 `unavailable` 并静默跳过。日历通过本机 Classic Outlook COM 只读默认日历，不存在时返回合法 `unavailable`；不能把 EventKit helper 当成 Windows 可执行文件。
- Windows 任务桥以 AppData 下的稳定伪 socket 路径为输入，将路径哈希为 named pipe。主进程、AgentBridge、IntegrationManager 与 PowerShell sender 必须收到同一个原始绝对路径；settings 与 lease 目录也从原始路径的 dirname 推导。若未来改传 `\\.\pipe\...`，这些目录必须显式传递，不能从 pipe 名反推。
- PowerShell sender 限制 stdin、provider、事件、session／turn ID 和 lease 大小；只传白名单状态元数据。Codex／Claude hooks 使用本地 sender 和 named pipe，不移植 macOS Unix socket 二进制。读取旧 lease、判断 generation 与原子替换必须处于同一个 session lock：延迟旧 start 不得覆盖 newer active / terminal，终态不得复活，prune 遇 refresh lock 必须 defer。
- Windows PowerShell 5.1 冷启动可能超过原生 sender 的 2 秒预算；重写后的 Codex／Claude hook timeout 至少为 5 秒但仍保持有界，不能因为沿用 macOS 数值而随机丢失首条任务事件。
- Windows 系统音效使用 Windows Media / SystemSounds 的固定映射，找不到文件时退回系统 beep；不得重分发 Apple 系统声音。
- Windows Portable 的 `process.execPath` 是临时解压后的内部程序，不能写入登录启动项；`src/core/startup-launch.js` 必须优先采用 electron-builder 注入的 `PORTABLE_EXECUTABLE_FILE` 外层路径。NSIS 安装版没有该变量时才回落到稳定的 `process.execPath`。
- 闹钟规则、边界翻转与性能面板位置使用共享配置迁移：快速计时只在最后 15 分钟持钟；性能面板保存左右、垂直位置与 2–28 px 距离，并显示 app CPU / RAM；旧配置必须得到安全默认值。
- Windows 设置页和快捷闹钟必须跟随 `prefers-color-scheme`，窗口加载底色也需根据 `nativeTheme` 选择，避免固定浅底与深色动态文字混用。平台专用文案要在每轮 i18n／config 渲染后重应用；自动化 CSS 和文案顺序回归都不是人工视觉验收。
- Windows 当前仅 x64，产物为 per-user NSIS、Portable EXE 与 ZIP。包版本由 `native-appkit/App/Info.plist` 注入，根 `package.json` 暂时保留 Electron 历史版本 `1.4.5`；建立统一版本源前不要手改两份版本冒充同步。
- Windows x64 已接入应用内 NSIS 更新：只信任专用 `blobfish-windows-latest.json`、固定 Setup 名称与官方 Release URL，下载时校验声明大小和 SHA-256，启动前再次校验；固定参数以 `shell: false` 启动当前用户安装器，静默安装必须包含 electron-builder NSIS 的 `--force-run` 才会在覆盖后重新打开新版。更新协议不要求代码签名，但包仍未签名，SHA-256 不等于验证发布者，SmartScreen 风险必须如实提示。
- 正式 tag workflow 已配置 Windows x64 build，并把 Setup、Portable、ZIP、SHA256SUMS 与稳定版专用 manifest 附到同一个 GitHub Release；Pre-release 不写稳定频道 manifest。`windows-local.yml` 仍是测试、包结构／PowerShell smoke 与短期 Actions artifact 的验证 workflow，不代替正式发布。
- Windows 日历只支持本机 Classic Outlook 默认日历；New Outlook 没有当前 COM 入口，应明确返回 `unavailable`，不得笼统写成「Outlook 均支持」。
- 截至 2026-08-23，新 Windows CI／正式 tag 流程尚无受确认的成功运行，真机与 GUI 仍未验收；非 Windows 主机不得声称已生成或运行 EXE。发布前须在真实 Windows 验证 NSIS／Portable／ZIP、应用内更新、托盘、登录启动、PowerShell sender→named pipe、Classic Outlook / New Outlook 降级、DPI、多屏与拖甩边界；视觉部分仍需维护者明确批准。
