import AppKit

enum AIUsagePanel {
    private static let width: CGFloat = 226
    private static let headerHeight: CGFloat = 28
    private static let providerHeight: CGFloat = 22
    private static let windowHeight: CGFloat = 32

    static func size(_ reading: AIUsageReading) -> CGSize {
        guard case let .snapshot(snapshot) = reading else {
            return CGSize(width: width, height: 57)
        }
        let rowCount = AIUsageProvider.allCases.reduce(0) { count, provider in
            count + (snapshot.reading(for: provider)?.windows.count ?? 0)
        }
        return CGSize(width: width, height: headerHeight + 6
                      + CGFloat(AIUsageProvider.allCases.count) * providerHeight
                      + CGFloat(rowCount) * windowHeight)
    }

    static func draw(_ reading: AIUsageReading, in rect: CGRect, locale: String, grassTheme: Bool) {
        let style = PerformancePanelStyle(grassTheme: grassTheme)
        style.drawBackground(in: rect)
        let inset = rect.insetBy(dx: 10, dy: 0)
        func text(_ value: String, at y: CGFloat, size: CGFloat = 10,
                  weight: NSFont.Weight = .regular, rightAligned: Bool = false) {
            let paragraph = NSMutableParagraphStyle()
            paragraph.alignment = rightAligned ? .right : .left
            paragraph.lineBreakMode = .byTruncatingTail
            (value as NSString).draw(in: CGRect(x: inset.minX, y: y, width: inset.width, height: 15),
                                    withAttributes: [
                .font: NSFont.monospacedDigitSystemFont(ofSize: size, weight: weight),
                .foregroundColor: style.textColor.withAlphaComponent(size < 10 ? 0.78 : 1),
                .paragraphStyle: paragraph,
            ])
        }
        func t(_ zh: InterfaceText, _ en: InterfaceText) -> String {
            InterfaceLanguage.text(zh, en, locale: locale)
        }
        text(t("AI 剩余额度", "AI quota remaining"), at: rect.maxY - 23, size: 11, weight: .semibold)
        let snapshot: AIUsageSnapshot
        switch reading {
        case .loading:
            text(t("正在读取 UsageNow…", "Reading UsageNow…"), at: rect.minY + 10)
            return
        case .appMissing:
            text(t("请将 UsageNow 安装到应用程序文件夹", "Install UsageNow in Applications"), at: rect.minY + 10)
            return
        case .snapshotUnavailable:
            text(t("请打开 UsageNow 刷新用量", "Open UsageNow to refresh usage"), at: rect.minY + 10)
            return
        case let .snapshot(value):
            snapshot = value
        }

        let now = Date()
        var y = rect.maxY - headerHeight
        for provider in AIUsageProvider.allCases {
            let entry = snapshot.reading(for: provider)
            y -= providerHeight
            text(provider.title, at: y + 4, weight: .semibold)
            if entry?.windows.isEmpty != false {
                text(t("无额度数据", "No quota data"), at: y + 4, size: 9, rightAligned: true)
            } else if entry?.stale == true {
                text(t("数据过期", "Stale"), at: y + 4, size: 9, rightAligned: true)
            }
            for window in entry?.windows ?? [] {
                y -= windowHeight
                let remaining = window.remaining(at: now)
                let duration = windowLabel(window, locale: locale)
                let label = [window.scope, duration].compactMap { $0 }.joined(separator: " · ")
                // Leave room for the percentage at the end of the row.
                let paragraph = NSMutableParagraphStyle()
                paragraph.lineBreakMode = .byTruncatingTail
                (label as NSString).draw(
                    in: CGRect(x: inset.minX, y: y + 18, width: inset.width - 42, height: 14),
                    withAttributes: [
                        .font: NSFont.systemFont(ofSize: 9),
                        .foregroundColor: style.textColor,
                        .paragraphStyle: paragraph,
                    ]
                )
                text(remaining.map { String(format: "%.0f%%", $0) } ?? "—",
                     at: y + 18, size: 10, weight: .semibold, rightAligned: true)
                let bar = CGRect(x: inset.minX, y: y + 13, width: inset.width, height: 4)
                PerformancePanelStyle.drawBar(in: bar, color: style.track)
                if let remaining {
                    PerformancePanelStyle.drawBar(
                        in: CGRect(x: bar.minX, y: bar.minY, width: bar.width * remaining / 100, height: bar.height),
                        color: style.appColor
                    )
                }
                text(resetLabel(window.resetsAt, now: now, locale: locale), at: y - 1, size: 9)
            }
        }
    }

    private static func windowLabel(_ window: AIUsageSnapshot.Window, locale: String) -> String {
        switch window.kind {
        case "fiveHour":
            return InterfaceLanguage.text("5 小时", "5 hours", locale: locale)
        case "weekly":
            return InterfaceLanguage.text("每周", "Weekly", locale: locale)
        default:
            guard let minutes = window.durationMinutes, minutes > 0 else {
                return InterfaceLanguage.text("额度", "Quota", locale: locale)
            }
            if minutes.isMultiple(of: 60) {
                return InterfaceLanguage.text("\(minutes / 60) 小时", "\(minutes / 60) hours", locale: locale)
            }
            return InterfaceLanguage.text("\(minutes) 分钟", "\(minutes) min", locale: locale)
        }
    }

    static func resetLabel(_ reset: Date?, now: Date, locale: String) -> String {
        guard let reset else { return InterfaceLanguage.text("重置时间未知", "Reset time unknown", locale: locale) }
        guard reset > now else {
            return InterfaceLanguage.text("重置时间已到，等待刷新", "Reset due · waiting for update", locale: locale)
        }
        let date = reset.formatted(.dateTime.month(.abbreviated).day().hour().minute().locale(Locale(identifier: locale)))
        let minutes = Int(ceil(reset.timeIntervalSince(now) / 60))
        let countdown: String
        if minutes >= 1440 {
            countdown = InterfaceLanguage.text("\(minutes / 1440) 天 \(minutes % 1440 / 60) 小时",
                                               "\(minutes / 1440)d \(minutes % 1440 / 60)h", locale: locale)
        } else if minutes >= 60 {
            countdown = InterfaceLanguage.text("\(minutes / 60) 小时 \(minutes % 60) 分",
                                               "\(minutes / 60)h \(minutes % 60)m", locale: locale)
        } else {
            countdown = InterfaceLanguage.text("\(minutes) 分钟", "\(minutes)m", locale: locale)
        }
        return InterfaceLanguage.text("\(date) 重置 · \(countdown)", "Reset \(date) · \(countdown) left", locale: locale)
    }
}
