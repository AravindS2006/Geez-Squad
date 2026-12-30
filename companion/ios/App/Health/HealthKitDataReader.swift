import Foundation
import HealthKit

struct HealthWeekReadResult: Sendable {
    let previewDays: [DailyHealthMetric]
    let payload: HealthExportPayload
    let readAt: Date
    let windowStartDate: Date
    let windowEndDate: Date
    let warnings: [String]
}

enum HealthKitReaderError: LocalizedError, Sendable {
    case unavailable
    case databaseInaccessible
    case readFailed(String)

    var errorDescription: String? {
        switch self {
        case .unavailable:
            return "Apple Health is not available on this device."
        case .databaseInaccessible:
            return "Unlock your device and try again. Apple Health data cannot be read while locked."
        case .readFailed(let detail):
            return detail
        }
    }
}

/// Strictly read-only HealthKit reader for steps, asleep duration, and active energy.
/// Never requests write permissions and never writes, logs, or transmits health data.
actor HealthKitDataReader {
    private let store = HKHealthStore()

    private static let stepType = HKQuantityType(.stepCount)
    private static let activeEnergyType = HKQuantityType(.activeEnergyBurned)
    private static let sleepType = HKCategoryType(.sleepAnalysis)

    private static let readObjectTypes: Set<HKObjectType> = [
        stepType,
        sleepType,
        activeEnergyType,
    ]

    /// Includes legacy unspecified asleep and all iOS 16+ asleep stages; excludes `inBed` and `awake`.
    private static let asleepRawValues: Set<Int> = [
        HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue,
        HKCategoryValueSleepAnalysis.asleepCore.rawValue,
        HKCategoryValueSleepAnalysis.asleepDeep.rawValue,
        HKCategoryValueSleepAnalysis.asleepREM.rawValue,
    ]

    static func isHealthDataAvailable() -> Bool {
        HKHealthStore.isHealthDataAvailable()
    }

    func authorizationRequestStatus() async -> HKAuthorizationRequestStatus {
        guard HKHealthStore.isHealthDataAvailable() else {
            return .unknown
        }
        do {
            return try await store.statusForAuthorizationRequest(
                toShare: [],
                read: Self.readObjectTypes
            )
        } catch {
            return .unknown
        }
    }

    /// Presents Apple's read-only permission sheet.
    /// Apple Health intentionally hides which read categories were granted or denied.
    func requestReadAuthorization() async throws {
        guard HKHealthStore.isHealthDataAvailable() else {
            throw HealthKitReaderError.unavailable
        }
        do {
            try await store.requestAuthorization(
                toShare: [],
                read: Self.readObjectTypes
            )
        } catch let hkError as HKError where hkError.code == .errorDatabaseInaccessible {
            throw HealthKitReaderError.databaseInaccessible
        } catch {
            throw HealthKitReaderError.readFailed("Could not open the Apple Health permission sheet.")
        }
    }

    /// Reads the last `dayCount` local calendar days (including `referenceDate`) on demand.
    func readLastWeek(
        endingOn referenceDate: Date = Date(),
        timeZone: TimeZone = .current
    ) async throws -> HealthWeekReadResult {
        guard HKHealthStore.isHealthDataAvailable() else {
            throw HealthKitReaderError.unavailable
        }

        let calendar = HealthExportContract.gregorianCalendar(timeZone: timeZone)
        let windowDates = HealthExportContract.dateWindow(
            endingOn: referenceDate,
            dayCount: HealthExportContract.dayCount,
            calendar: calendar
        )
        guard
            let windowStart = windowDates.first,
            let lastDayStart = windowDates.last,
            let windowEnd = calendar.date(byAdding: .day, value: 1, to: lastDayStart)
        else {
            throw HealthKitReaderError.readFailed("Could not calculate the 7-day calendar window.")
        }

        let validDateKeys = Set(windowDates.map { HealthExportContract.formatISODate($0, calendar: calendar) })
        let samplePredicate = HKQuery.predicateForSamples(withStart: windowStart, end: windowEnd, options: [])
        var warnings: [String] = []

        var stepsByDate: [String: Int] = [:]
        do {
            let stepsResult = try await readCumulativeQuantityByDay(
                type: Self.stepType,
                unit: .count(),
                predicate: samplePredicate,
                windowStart: windowStart,
                lastDayStart: lastDayStart,
                validDateKeys: validDateKeys,
                calendar: calendar,
                normalizer: HealthExportContract.normalizeSteps
            )
            stepsByDate = stepsResult.valuesByDate
            if !stepsResult.outOfRangeDates.isEmpty {
                warnings.append("Steps exceeded \(HealthExportContract.maxSteps) and were omitted for: \(stepsResult.outOfRangeDates.joined(separator: ", ")).")
            }
        } catch let error as HealthKitReaderError {
            if case .databaseInaccessible = error { throw error }
            warnings.append("Steps could not be read.")
        } catch {
            warnings.append("Steps could not be read.")
        }

        var sleepMinutesByDate: [String: Int] = [:]
        do {
            let sleepResult = try await readSleepMinutesByDay(
                predicate: samplePredicate,
                windowDates: windowDates,
                calendar: calendar
            )
            sleepMinutesByDate = sleepResult.minutesByDate
            if !sleepResult.outOfRangeDates.isEmpty {
                warnings.append("Sleep exceeded \(HealthExportContract.maxSleepMinutes) min and was omitted for: \(sleepResult.outOfRangeDates.joined(separator: ", ")).")
            }
        } catch let error as HealthKitReaderError {
            if case .databaseInaccessible = error { throw error }
            warnings.append("Sleep could not be read.")
        } catch {
            warnings.append("Sleep could not be read.")
        }

        var activeKcalByDate: [String: Int] = [:]
        do {
            let kcalResult = try await readCumulativeQuantityByDay(
                type: Self.activeEnergyType,
                unit: .kilocalorie(),
                predicate: samplePredicate,
                windowStart: windowStart,
                lastDayStart: lastDayStart,
                validDateKeys: validDateKeys,
                calendar: calendar,
                normalizer: HealthExportContract.normalizeActiveKcal
            )
            activeKcalByDate = kcalResult.valuesByDate
            if !kcalResult.outOfRangeDates.isEmpty {
                warnings.append("Active kcal exceeded \(HealthExportContract.maxActiveKcal) and were omitted for: \(kcalResult.outOfRangeDates.joined(separator: ", ")).")
            }
        } catch let error as HealthKitReaderError {
            if case .databaseInaccessible = error { throw error }
            warnings.append("Active energy could not be read.")
        } catch {
            warnings.append("Active energy could not be read.")
        }

        let previewDays = HealthExportContract.buildPreviewDays(
            windowDates: windowDates,
            stepsByDate: stepsByDate,
            sleepMinutesByDate: sleepMinutesByDate,
            activeKcalByDate: activeKcalByDate,
            calendar: calendar
        )
        let payload = HealthExportContract.buildExportPayload(previewDays: previewDays)

        return HealthWeekReadResult(
            previewDays: previewDays,
            payload: payload,
            readAt: Date(),
            windowStartDate: windowStart,
            windowEndDate: lastDayStart,
            warnings: warnings
        )
    }

    private func readCumulativeQuantityByDay(
        type: HKQuantityType,
        unit: HKUnit,
        predicate: NSPredicate,
        windowStart: Date,
        lastDayStart: Date,
        validDateKeys: Set<String>,
        calendar: Calendar,
        normalizer: (Double?) -> MetricNormalizationResult
    ) async throws -> (valuesByDate: [String: Int], outOfRangeDates: [String]) {
        let descriptor = HKStatisticsCollectionQueryDescriptor(
            predicate: .quantitySample(type: type, predicate: predicate),
            options: .cumulativeSum,
            anchorDate: windowStart,
            intervalComponents: DateComponents(day: 1)
        )

        let collection: HKStatisticsCollection
        do {
            collection = try await descriptor.result(for: store)
        } catch let hkError as HKError {
            switch hkError.code {
            case .errorNoData:
                return ([:], [])
            case .errorDatabaseInaccessible:
                throw HealthKitReaderError.databaseInaccessible
            default:
                throw hkError
            }
        }

        var valuesByDate: [String: Int] = [:]
        var outOfRangeDates: [String] = []
        collection.enumerateStatistics(from: windowStart, to: lastDayStart) { statistics, _ in
            let dateKey = HealthExportContract.formatISODate(statistics.startDate, calendar: calendar)
            guard validDateKeys.contains(dateKey) else {
                return
            }
            let rawValue = statistics.sumQuantity()?.doubleValue(for: unit)
            switch normalizer(rawValue) {
            case .value(let normalized):
                valuesByDate[dateKey] = normalized
            case .exceededMax:
                outOfRangeDates.append(dateKey)
            case .absent:
                break
            }
        }

        return (valuesByDate, outOfRangeDates.sorted())
    }

    private func readSleepMinutesByDay(
        predicate: NSPredicate,
        windowDates: [Date],
        calendar: Calendar
    ) async throws -> SleepAggregationResult {
        let descriptor = HKSampleQueryDescriptor(
            predicates: [.categorySample(type: Self.sleepType, predicate: predicate)],
            sortDescriptors: [SortDescriptor(\.startDate, order: .forward)]
        )

        let samples: [HKCategorySample]
        do {
            samples = try await descriptor.result(for: store)
        } catch let hkError as HKError {
            switch hkError.code {
            case .errorNoData:
                return SleepAggregationResult(minutesByDate: [:], outOfRangeDates: [])
            case .errorDatabaseInaccessible:
                throw HealthKitReaderError.databaseInaccessible
            default:
                throw hkError
            }
        }

        let asleepIntervals = samples
            .filter { Self.asleepRawValues.contains($0.value) }
            .map { SleepInterval(start: $0.startDate, end: $0.endDate) }

        return HealthExportContract.aggregateSleepMinutesByDay(
            intervals: asleepIntervals,
            windowDates: windowDates,
            calendar: calendar
        )
    }
}
