import Foundation

enum AIUsageProvider: String, CaseIterable {
    case codex, claudeCode, antigravity

    var title: String {
        switch self {
        case .codex: "Codex"
        case .claudeCode: "Claude Code"
        case .antigravity: "Antigravity"
        }
    }
}

struct AIUsageSnapshot: Decodable {
    struct Provider: Decodable {
        let id: String
        let provider: String
        let stale: Bool
        let windows: [Window]
    }

    struct Window: Decodable {
        let kind: String
        let durationMinutes: Int?
        let scope: String?
        let remainingPercent: Double?
        let resetsAt: Date?

        func remaining(at now: Date) -> Double? {
            guard let remainingPercent, (0...100).contains(remainingPercent),
                  resetsAt.map({ $0 > now }) ?? true else { return nil }
            return remainingPercent
        }
    }

    let schemaVersion: Int
    let providers: [Provider]

    func reading(for provider: AIUsageProvider) -> Provider? {
        let matches = providers.filter { $0.provider == provider.rawValue }
        return matches.first { $0.id == provider.rawValue } ?? matches.first
    }

    static func decode(_ data: Data) throws -> AIUsageSnapshot {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let snapshot = try decoder.decode(Self.self, from: data)
        guard snapshot.schemaVersion == 1 else { throw CocoaError(.fileReadUnknown) }
        return snapshot
    }
}

enum AIUsageReading {
    case loading
    case appMissing
    case snapshotUnavailable
    case snapshot(AIUsageSnapshot)
}

final class AIUsageMonitor {
    var onReading: ((AIUsageReading) -> Void)?
    private var timer: Timer?
    private var isReading = false

    deinit { timer?.invalidate() }

    func start() {
        guard timer == nil else { return }
        onReading?(.loading)
        let timer = Timer(timeInterval: 30, repeats: true) { [weak self] _ in self?.refresh() }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
        refresh()
    }

    func stop() {
        timer?.invalidate()
        timer = nil
    }

    private func refresh() {
        guard !isReading else { return }
        isReading = true
        DispatchQueue.global(qos: .utility).async {
            let reading = Self.read()
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.isReading = false
                if self.timer != nil { self.onReading?(reading) }
            }
        }
    }

    private static func read() -> AIUsageReading {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let applications = [URL(fileURLWithPath: "/Applications"), home.appendingPathComponent("Applications")]
        let helpers = applications.map {
            $0.appendingPathComponent("UsageNow.app/Contents/Helpers/usagenow")
        }
        guard let executable = helpers.first(where: {
            FileManager.default.isExecutableFile(atPath: $0.path)
        }) else { return .appMissing }

        // UsageNow's public JSON command reads only its display snapshot.
        guard let result = try? BoundedProcessRunner.run(
            executableURL: executable, arguments: ["status", "--json"],
            timeout: 5, captureStandardOutput: true
        ), result.terminationStatus == 0,
              let snapshot = try? AIUsageSnapshot.decode(result.standardOutput) else {
            return .snapshotUnavailable
        }
        return .snapshot(snapshot)
    }
}
