import Foundation

enum HealthExportContract {
    static let version = 1
    static let source = "Apple Health"
    static let dayCount = 7
    static let maxDays = 31
    static let maxSteps = 250_000
    static let maxSleepMinutes = 1_440
    static let maxActiveKcal = 30_000
    static let maxFileBytes = 15_000

    static func gregorianCalendar(timeZone: TimeZone = .current) -> Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        calendar.locale = Locale(identifier: "en_US_POSIX")
        return calendar
    }

    /// Formats a date as a strict Gregorian ASCII ISO local date ("YYYY-MM-DD").
    static func formatISODate(_ date: Date, calendar: Calendar = gregorianCalendar()) -> String {
        let components = calendar.dateComponents([.year, .month, .day], from: date)
        let year = components.year ?? 0
        let month = components.month ?? 0
        let day = components.day ?? 0
        return String(format: "%04d-%02d-%02d", locale: Locale(identifier: "en_US_POSIX"), year, month, day)
    }

    /// Validates that a string is a real calendar date in strict "YYYY-MM-DD" format.
    static func isValidISODate(_ string: String) -> Bool {
        let bytes = Array(string.utf8)
        guard bytes.count == 10, bytes[4] == UInt8(ascii: "-"), bytes[7] == UInt8(ascii: "-") else {
            return false
        }
        let digitIndices = [0, 1, 2, 3, 5, 6, 8, 9]
        for index in digitIndices where bytes[index] < UInt8(ascii: "0") || bytes[index] > UInt8(ascii: "9") {
            return false
        }
        guard
            let year = Int(string.prefix(4)),
            let month = Int(string.dropFirst(5).prefix(2)),
            let day = Int(string.suffix(2)),
            (1...12).contains(month),
            (1...31).contains(day)
        else {
            return false
        }

        let utcCalendar = gregorianCalendar(timeZone: TimeZone(secondsFromGMT: 0) ?? .gmt)
        let components = DateComponents(calendar: utcCalendar, timeZone: utcCalendar.timeZone, year: year, month: month, day: day)
        guard let date = utcCalendar.date(from: components) else {
            return false
        }
        return formatISODate(date, calendar: utcCalendar) == string
    }

    /// Returns `dayCount` consecutive local start-of-day dates ending on `referenceDate` inclusive, ascending.
    static func dateWindow(
        endingOn referenceDate: Date,
        dayCount: Int = dayCount,
        calendar: Calendar = gregorianCalendar()
    ) -> [Date] {
        precondition(dayCount > 0, "dayCount must be positive")
        let todayStart = calendar.startOfDay(for: referenceDate)
        return (0..<dayCount).reversed().compactMap { offset in
            calendar.date(byAdding: .day, value: -offset, to: todayStart)
        }
    }

    static func suggestedFileBaseName(
        endingOn referenceDate: Date,
        calendar: Calendar = gregorianCalendar()
    ) -> String {
        "geez-squad-apple-health-\(formatISODate(referenceDate, calendar: calendar))"
    }

    static func suggestedFileName(
        endingOn referenceDate: Date,
        calendar: Calendar = gregorianCalendar()
    ) -> String {
        "\(suggestedFileBaseName(endingOn: referenceDate, calendar: calendar)).json"
    }

    /// Normalizes a cumulative step count to an integer in 1...maxSteps.
    /// Absent, non-finite, non-positive, and truncated-to-zero values are omitted instead of inventing 0.
    static func normalizeSteps(_ rawCount: Double?) -> MetricNormalizationResult {
        normalizeRoundedPositive(rawCount, maxValue: maxSteps)
    }

    /// Normalizes asleep duration in seconds by flooring to whole completed minutes in 1...maxSleepMinutes.
    /// Absent, non-finite, non-positive, and sub-minute totals are omitted instead of inventing 0.
    static func normalizeSleepSeconds(_ rawSeconds: TimeInterval?) -> MetricNormalizationResult {
        guard let rawSeconds, rawSeconds.isFinite, rawSeconds > 0 else {
            return .absent
        }
        let flooredMinutesDouble = floor(rawSeconds / 60.0)
        guard flooredMinutesDouble >= 1 else {
            return .absent
        }
        guard flooredMinutesDouble <= Double(maxSleepMinutes) else {
            return .exceededMax
        }
        return .value(Int(flooredMinutesDouble))
    }

    /// Normalizes active energy in kilocalories by rounding to the nearest integer in 1...maxActiveKcal.
    /// Absent, non-finite, non-positive, and values that round to 0 (e.g. 0.4 kcal) are omitted.
    static func normalizeActiveKcal(_ rawKilocalories: Double?) -> MetricNormalizationResult {
        normalizeRoundedPositive(rawKilocalories, maxValue: maxActiveKcal)
    }

    /// Merges overlapping or contiguous intervals after discarding empty/inverted intervals.
    static func mergeIntervals(_ intervals: [SleepInterval]) -> [SleepInterval] {
        let sorted = intervals
            .filter { $0.end > $0.start }
            .sorted { lhs, rhs in
                if lhs.start == rhs.start {
                    return lhs.end < rhs.end
                }
                return lhs.start < rhs.start
            }

        guard var current = sorted.first else {
            return []
        }

        var merged: [SleepInterval] = []
        for next in sorted.dropFirst() {
            if next.start <= current.end {
                if next.end > current.end {
                    current = SleepInterval(start: current.start, end: next.end)
                }
            } else {
                merged.append(current)
                current = next
            }
        }
        merged.append(current)
        return merged
    }

    /// Merges overlapping asleep intervals to prevent multi-device double-counting,
    /// then clips each merged interval to local calendar day boundaries `[dayStart, nextDayStart)`.
    static func aggregateSleepMinutesByDay(
        intervals: [SleepInterval],
        windowDates: [Date],
        calendar: Calendar = gregorianCalendar()
    ) -> SleepAggregationResult {
        let merged = mergeIntervals(intervals)
        guard !merged.isEmpty, !windowDates.isEmpty else {
            return SleepAggregationResult(minutesByDate: [:], outOfRangeDates: [])
        }

        var secondsByDate: [String: TimeInterval] = [:]
        for dayStart in windowDates {
            guard let dayEnd = calendar.date(byAdding: .day, value: 1, to: dayStart) else {
                continue
            }
            var totalSeconds: TimeInterval = 0
            for interval in merged {
                if interval.end <= dayStart {
                    continue
                }
                if interval.start >= dayEnd {
                    break
                }
                let clippedStart = max(interval.start, dayStart)
                let clippedEnd = min(interval.end, dayEnd)
                if clippedEnd > clippedStart {
                    totalSeconds += clippedEnd.timeIntervalSince(clippedStart)
                }
            }
            if totalSeconds > 0 {
                secondsByDate[formatISODate(dayStart, calendar: calendar)] = totalSeconds
            }
        }

        var minutesByDate: [String: Int] = [:]
        var outOfRangeDates: [String] = []
        for (dateKey, seconds) in secondsByDate.sorted(by: { $0.key < $1.key }) {
            switch normalizeSleepSeconds(seconds) {
            case .value(let minutes):
                minutesByDate[dateKey] = minutes
            case .exceededMax:
                outOfRangeDates.append(dateKey)
            case .absent:
                break
            }
        }
        return SleepAggregationResult(minutesByDate: minutesByDate, outOfRangeDates: outOfRangeDates)
    }

    /// Builds the full ascending window for on-screen preview, preserving `nil` for missing metrics.
    static func buildPreviewDays(
        windowDates: [Date],
        stepsByDate: [String: Int],
        sleepMinutesByDate: [String: Int],
        activeKcalByDate: [String: Int],
        calendar: Calendar = gregorianCalendar()
    ) -> [DailyHealthMetric] {
        windowDates.map { date in
            let key = formatISODate(date, calendar: calendar)
            return DailyHealthMetric(
                date: key,
                steps: stepsByDate[key],
                sleepMinutes: sleepMinutesByDate[key],
                activeKcal: activeKcalByDate[key]
            )
        }
    }

    /// Builds the exportable payload restricted to days that have at least one metric.
    static func buildExportPayload(previewDays: [DailyHealthMetric]) -> HealthExportPayload {
        HealthExportPayload(
            version: version,
            source: source,
            days: previewDays.filter(\.hasAnyMetric)
        )
    }

    private static func normalizeRoundedPositive(_ rawValue: Double?, maxValue: Int) -> MetricNormalizationResult {
        guard let rawValue, rawValue.isFinite, rawValue > 0 else {
            return .absent
        }
        let roundedValue = rawValue.rounded()
        guard roundedValue >= 1 else {
            return .absent
        }
        guard roundedValue <= Double(maxValue) else {
            return .exceededMax
        }
        return .value(Int(roundedValue))
    }
}

enum MetricNormalizationResult: Equatable, Sendable {
    case value(Int)
    case absent
    case exceededMax
}

struct SleepInterval: Equatable, Sendable {
    let start: Date
    let end: Date
}

struct SleepAggregationResult: Equatable, Sendable {
    let minutesByDate: [String: Int]
    let outOfRangeDates: [String]
}

/// Daily aggregated metrics for one local calendar date.
/// Absent (`nil`) metrics are omitted from exported JSON and shown as "—" in the UI.
struct DailyHealthMetric: Equatable, Identifiable, Sendable {
    let date: String
    let steps: Int?
    let sleepMinutes: Int?
    let activeKcal: Int?

    init(date: String, steps: Int? = nil, sleepMinutes: Int? = nil, activeKcal: Int? = nil) {
        self.date = date
        self.steps = steps
        self.sleepMinutes = sleepMinutes
        self.activeKcal = activeKcal
    }

    var id: String { date }

    var hasAnyMetric: Bool {
        steps != nil || sleepMinutes != nil || activeKcal != nil
    }
}

/// Export JSON root contract matching `src/lib/health-import.ts`:
/// `{ "version": 1, "source": "Apple Health", "days": [{ "date": "YYYY-MM-DD", ... }] }`
struct HealthExportPayload: Equatable, Sendable {
    let version: Int
    let source: String
    let days: [DailyHealthMetric]

    init(
        version: Int = HealthExportContract.version,
        source: String = HealthExportContract.source,
        days: [DailyHealthMetric]
    ) {
        self.version = version
        self.source = source
        self.days = days
    }

    /// Validates all constraints enforced by `src/lib/health-import.ts` and the 15 KB upload limit.
    func validationIssues(encodedByteCount: Int? = nil) -> [String] {
        var issues: [String] = []
        if version != HealthExportContract.version {
            issues.append("Export version must be \(HealthExportContract.version).")
        }
        if source != HealthExportContract.source && source != "Health Connect" {
            issues.append("Export source must be \"Apple Health\" or \"Health Connect\".")
        }
        if days.isEmpty {
            issues.append("No recorded metrics found in the last 7 days. Geez Squad requires at least 1 day with data.")
        } else if days.count > HealthExportContract.maxDays {
            issues.append("Export cannot include more than \(HealthExportContract.maxDays) days.")
        }

        var seenDates = Set<String>()
        for day in days {
            if !HealthExportContract.isValidISODate(day.date) {
                issues.append("Invalid calendar date: \(day.date).")
            }
            if !seenDates.insert(day.date).inserted {
                issues.append("Duplicate calendar date: \(day.date).")
            }
            if !day.hasAnyMetric {
                issues.append("Day \(day.date) has no metrics.")
            }
            if let steps = day.steps, !(0...HealthExportContract.maxSteps).contains(steps) {
                issues.append("Steps for \(day.date) must be between 0 and \(HealthExportContract.maxSteps).")
            }
            if let sleep = day.sleepMinutes, !(0...HealthExportContract.maxSleepMinutes).contains(sleep) {
                issues.append("Sleep for \(day.date) must be between 0 and \(HealthExportContract.maxSleepMinutes) minutes.")
            }
            if let kcal = day.activeKcal, !(0...HealthExportContract.maxActiveKcal).contains(kcal) {
                issues.append("Active kcal for \(day.date) must be between 0 and \(HealthExportContract.maxActiveKcal).")
            }
        }

        if let encodedByteCount, encodedByteCount > HealthExportContract.maxFileBytes {
            issues.append("Export JSON is \(encodedByteCount) bytes, exceeding the \(HealthExportContract.maxFileBytes)-byte import limit.")
        }

        return issues
    }
}

/// Dependency-free deterministic RFC 8259 JSON encoder for `HealthExportPayload`.
/// Preserves exact key order, emits bare integer literals, and omits absent (`nil`) fields.
enum HealthExportJSONSerializer {
    static func encode(_ payload: HealthExportPayload, pretty: Bool = true) -> String {
        let nl = pretty ? "\n" : ""
        let indent1 = pretty ? "  " : ""
        let indent2 = pretty ? "    " : ""
        let indent3 = pretty ? "      " : ""
        let sep = pretty ? ": " : ":"

        var out = "{\(nl)"
        out += "\(indent1)\"version\"\(sep)\(payload.version),\(nl)"
        out += "\(indent1)\"source\"\(sep)\(quoteJSON(payload.source)),\(nl)"
        out += "\(indent1)\"days\"\(sep)["

        if !payload.days.isEmpty {
            out += nl
            for (dayIndex, day) in payload.days.enumerated() {
                out += "\(indent2){\(nl)"
                var fields: [(String, String)] = [("date", quoteJSON(day.date))]
                if let steps = day.steps {
                    fields.append(("steps", String(steps)))
                }
                if let sleepMinutes = day.sleepMinutes {
                    fields.append(("sleepMinutes", String(sleepMinutes)))
                }
                if let activeKcal = day.activeKcal {
                    fields.append(("activeKcal", String(activeKcal)))
                }
                for (fieldIndex, field) in fields.enumerated() {
                    out += "\(indent3)\(quoteJSON(field.0))\(sep)\(field.1)"
                    if fieldIndex < fields.count - 1 {
                        out += ","
                    }
                    out += nl
                }
                out += "\(indent2)}"
                if dayIndex < payload.days.count - 1 {
                    out += ","
                }
                out += nl
            }
            out += indent1
        }

        out += "]\(nl)}"
        if pretty {
            out += "\n"
        }
        return out
    }

    static func encodeUTF8(_ payload: HealthExportPayload, pretty: Bool = true) -> Data {
        Data(encode(payload, pretty: pretty).utf8)
    }

    static func quoteJSON(_ value: String) -> String {
        var result = "\""
        result.reserveCapacity(value.count + 2)
        for scalar in value.unicodeScalars {
            switch scalar.value {
            case 0x22: result += "\\\""
            case 0x5C: result += "\\\\"
            case 0x08: result += "\\b"
            case 0x0C: result += "\\f"
            case 0x0A: result += "\\n"
            case 0x0D: result += "\\r"
            case 0x09: result += "\\t"
            case 0x00..<0x20:
                result += String(format: "\\u%04x", locale: Locale(identifier: "en_US_POSIX"), scalar.value)
            default:
                result.unicodeScalars.append(scalar)
            }
        }
        result += "\""
        return result
    }
}
