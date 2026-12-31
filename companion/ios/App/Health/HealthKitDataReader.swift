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

enum HealthKitBackgroundDeliveryStatus: Equatable, Sendable {
    case active
    case partial(enabledCount: Int, totalCount: Int)
    case unavailable
    case failed
}

/// Strictly read-only HealthKit reader for steps, asleep duration, and active energy.
/// Never requests write permissions and never writes, logs, or transmits health data.
actor HealthKitDataReader {
    private let store = HKHealthStore()
    private var observerQueries: [HKObserverQuery] = []
    private var lastBackgroundStatus: HealthKitBackgroundDeliveryStatus?
    private var desiredBackgroundDeliveryEnabled = false
    private var backgroundDeliveryGeneration: UInt64 = 0
    private var backgroundDeliveryTail: Task<Void, Never>?

    private static let stepType = HKQuantityType(.stepCount)
    private static let activeEnergyType = HKQuantityType(.activeEnergyBurned)
    private static let sleepType = HKCategoryType(.sleepAnalysis)

    private static let sampleTypes: [HKSampleType] = [
        stepType,
        sleepType,
        activeEnergyType,
    ]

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

    /// Registers read-only `HKObserverQuery` observers and hourly background delivery.
    /// Serialized and generation-guarded across actor suspension points so duplicate launch
    /// calls do not stack observers and a concurrent disable cannot be overridden.
    func enableBackgroundDelivery(
        onUpdate: @escaping @Sendable () async -> Void
    ) async -> HealthKitBackgroundDeliveryStatus {
        guard HKHealthStore.isHealthDataAvailable() else {
            return .unavailable
        }
        if !desiredBackgroundDeliveryEnabled {
            desiredBackgroundDeliveryEnabled = true
            backgroundDeliveryGeneration &+= 1
        }
        let generation = backgroundDeliveryGeneration
        let previous = backgroundDeliveryTail
        let task = Task<HealthKitBackgroundDeliveryStatus, Never> {
            await previous?.value
            return await self.performEnableBackgroundDelivery(
                generation: generation,
                onUpdate: onUpdate
            )
        }
        backgroundDeliveryTail = Task { _ = await task.value }
        return await task.value
    }

    /// Stops all observer queries and disables HealthKit background delivery for read-only scopes.
    /// Invalidates any in-flight enable immediately and serializes teardown behind prior operations.
    func disableBackgroundDelivery() async {
        desiredBackgroundDeliveryEnabled = false
        backgroundDeliveryGeneration &+= 1
        stopObserverQueries()
        lastBackgroundStatus = nil
        let previous = backgroundDeliveryTail
        let task = Task<Void, Never> {
            await previous?.value
            await self.performDisableBackgroundDelivery()
        }
        backgroundDeliveryTail = task
        await task.value
    }

    private func performEnableBackgroundDelivery(
        generation: UInt64,
        onUpdate: @escaping @Sendable () async -> Void
    ) async -> HealthKitBackgroundDeliveryStatus {
        guard desiredBackgroundDeliveryEnabled, backgroundDeliveryGeneration == generation else {
            return .failed
        }
        guard HKHealthStore.isHealthDataAvailable() else {
            return .unavailable
        }
        if observerQueries.count == Self.sampleTypes.count, let lastBackgroundStatus {
            return lastBackgroundStatus
        }

        stopObserverQueries()
        lastBackgroundStatus = nil

        var enabledCount = 0
        for sampleType in Self.sampleTypes {
            guard desiredBackgroundDeliveryEnabled, backgroundDeliveryGeneration == generation else {
                stopObserverQueries()
                lastBackgroundStatus = nil
                return .failed
            }

            let query = HKObserverQuery(sampleType: sampleType, predicate: nil) { _, completionHandler, error in
                guard error == nil else {
                    completionHandler()
                    return
                }
                Task {
                    await onUpdate()
                    completionHandler()
                }
            }
            store.execute(query)
            observerQueries.append(query)

            do {
                try await store.enableBackgroundDelivery(for: sampleType, frequency: .hourly)
                guard desiredBackgroundDeliveryEnabled, backgroundDeliveryGeneration == generation else {
                    stopObserverQueries()
                    lastBackgroundStatus = nil
                    return .failed
                }
                enabledCount += 1
            } catch {
                guard desiredBackgroundDeliveryEnabled, backgroundDeliveryGeneration == generation else {
                    stopObserverQueries()
                    lastBackgroundStatus = nil
                    return .failed
                }
                continue
            }
        }

        guard desiredBackgroundDeliveryEnabled, backgroundDeliveryGeneration == generation else {
            stopObserverQueries()
            lastBackgroundStatus = nil
            return .failed
        }

        let status: HealthKitBackgroundDeliveryStatus
        if enabledCount == Self.sampleTypes.count {
            status = .active
        } else if enabledCount > 0 {
            status = .partial(enabledCount: enabledCount, totalCount: Self.sampleTypes.count)
        } else {
            status = .failed
        }
        lastBackgroundStatus = status
        return status
    }

    private func performDisableBackgroundDelivery() async {
        stopObserverQueries()
        lastBackgroundStatus = nil
        guard HKHealthStore.isHealthDataAvailable() else {
            return
        }
        for sampleType in Self.sampleTypes {
            try? await store.disableBackgroundDelivery(for: sampleType)
        }
    }

    private func stopObserverQueries() {
        for query in observerQueries {
            store.stop(query)
        }
        observerQueries.removeAll()
    }
}
