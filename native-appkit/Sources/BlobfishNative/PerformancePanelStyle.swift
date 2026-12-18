import AppKit

struct PerformancePanelStyle {
    let background: NSColor
    let outline: NSColor
    let track: NSColor
    let systemColor: NSColor
    let appColor: NSColor
    let textColor: NSColor

    init(grassTheme: Bool) {
        background = grassTheme
            ? NSColor(srgbRed: 0.977, green: 0.982, blue: 0.934, alpha: 0.94)
            : NSColor(srgbRed: 1, green: 0.969, blue: 0.976, alpha: 0.94)
        outline = grassTheme
            ? NSColor(srgbRed: 0.49, green: 0.55, blue: 0.31, alpha: 0.28)
            : NSColor(srgbRed: 0.78, green: 0.49, blue: 0.58, alpha: 0.25)
        track = grassTheme
            ? NSColor(srgbRed: 0.933, green: 0.941, blue: 0.847, alpha: 0.9)
            : NSColor(srgbRed: 0.973, green: 0.910, blue: 0.929, alpha: 0.9)
        systemColor = grassTheme
            ? NSColor(srgbRed: 0.804, green: 0.831, blue: 0.565, alpha: 0.92)
            : NSColor(srgbRed: 0.945, green: 0.804, blue: 0.839, alpha: 0.94)
        appColor = grassTheme
            ? NSColor(srgbRed: 0.39, green: 0.48, blue: 0.23, alpha: 0.98)
            : NSColor(srgbRed: 0.78, green: 0.49, blue: 0.58, alpha: 0.98)
        textColor = NSColor(srgbRed: 0.29, green: 0.36, blue: 0.35, alpha: 1)
    }

    func drawBackground(in rect: CGRect, scale visualScale: CGFloat = 1) {
        let cornerRadius = 8 * visualScale
        let path = NSBezierPath(roundedRect: rect, xRadius: cornerRadius, yRadius: cornerRadius)
        NSGraphicsContext.saveGraphicsState()
        let shadow = NSShadow()
        shadow.shadowBlurRadius = 5 * visualScale
        shadow.shadowOffset = NSSize(width: 0, height: -1.5 * visualScale)
        shadow.shadowColor = NSColor(calibratedRed: 0.15, green: 0.21, blue: 0.20, alpha: 0.10)
        shadow.set()
        background.setFill()
        path.fill()
        NSGraphicsContext.restoreGraphicsState()
        outline.setStroke()
        path.lineWidth = 1
        path.stroke()
    }

    static func drawBar(in rect: CGRect, color: NSColor) {
        guard rect.width > 0, rect.height > 0 else { return }
        let radius = min(rect.width, rect.height) / 2
        color.setFill()
        NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
    }
}
