import XCTest
@testable import GeezSquadHealthExport

final class HealthExportContractTests: XCTestCase {
    private let utc = TimeZone(secondsFromGMT: 0)!

    private func makeUTCDate(year: Int, month: Int, day: Int, hour: Int = 0, minute: Int = 0, second: Int = 0) -> Date {
        let calendar = HealthExportContract.gregorianCalendar(timeZone: utc)
        return calendar.date(
            from: DateComponents(calendar: calendar, timeZone: utc, year: year, month: month, day: day, hour: hour, minute: minute, second: second)
        )!
    }

    func testDateWindowReturnsSevenAscendingDaysIncludingToday() {
        let calendar = HealthExportContract.gregorianCalendar(timeZone: utc)
        let today = makeUTCDate(year: 2026, month: 3, day: 2, hour: 15, minute: 30)
        let window = HealthExportContract.dateWindow(endingOn: today, calendar: calendar)
        let keys = window.map { HealthExportContract.formatISODate($0, calendar: calendar) }

        XCTAssertEqual(keys, [
            "2026-02-24",
            "2026-02-25",
            "2026-02-26",
            "2026-02-27",
            "2026-02-28",
            "2026-03-01",
            "2026-03-02",
        ])
    }

    func testDateWindowHandlesLeapYearAndYearRollover() {
        let calendar = HealthExportContract.gregorianCalendar(timeZone: utc)

        let leapKeys = HealthExportContract.dateWindow(
            endingOn: makeUTCDate(year: 2024, month: 3, day: 1),
            calendar: calendar
        ).map { HealthExportContract.formatISODate($0, calendar: calendar) }
        XCTAssertTrue(leapKeys.contains("2024-02-29"))
        XCTAssertEqual(leapKeys.first, "2024-02-24")

        let yearKeys = HealthExportContract.dateWindow(
            endingOn: makeUTCDate(year: 2027, month: 1, day: 2),
            calendar: calendar
        ).map { HealthExportContract.formatISODate($0, calendar: calendar) }
        XCTAssertEqual(yearKeys.first, "2026-12-27")
        XCTAssertEqual(yearKeys.last, "2027-01-02")
    }

    func testNormalizationOmitsAbsentNonPositiveTruncatedZeroAndFlagsBounds() {
        XCTAssertEqual(HealthExportContract.normalizeSteps(nil), .absent)
        XCTAssertEqual(HealthExportContract.normalizeSteps(0), .absent)
        XCTAssertEqual(HealthExportContract.normalizeSteps(-10), .absent)
        XCTAssertEqual(HealthExportContract.normalizeSteps(.nan), .absent)
        XCTAssertEqual(HealthExportContract.normalizeSteps(8420), .value(8420))
        XCTAssertEqual(HealthExportContract.normalizeSteps(250_000), .value(250_000))
        XCTAssertEqual(HealthExportContract.normalizeSteps(250_001), .exceededMax)

        XCTAssertEqual(HealthExportContract.normalizeSleepSeconds(nil), .absent)
        XCTAssertEqual(HealthExportContract.normalizeSleepSeconds(0), .absent)
        XCTAssertEqual(HealthExportContract.normalizeSleepSeconds(-60), .absent)
        XCTAssertEqual(HealthExportContract.normalizeSleepSeconds(45), .absent)
        XCTAssertEqual(HealthExportContract.normalizeSleepSeconds(7 * 3600 + 30 * 60 + 50), .value(450))
        XCTAssertEqual(HealthExportContract.normalizeSleepSeconds(1_440 * 60), .value(1_440))
        XCTAssertEqual(HealthExportContract.normalizeSleepSeconds(1_441 * 60), .exceededMax)

        XCTAssertEqual(HealthExportContract.normalizeActiveKcal(nil), .absent)
        XCTAssertEqual(HealthExportContract.normalizeActiveKcal(.infinity), .absent)
        XCTAssertEqual(HealthExportContract.normalizeActiveKcal(0), .absent)
        XCTAssertEqual(HealthExportContract.normalizeActiveKcal(-5.2), .absent)
        XCTAssertEqual(HealthExportContract.normalizeActiveKcal(0.4), .absent)
        XCTAssertEqual(HealthExportContract.normalizeActiveKcal(314.6), .value(315))
        XCTAssertEqual(HealthExportContract.normalizeActiveKcal(30_000), .value(30_000))
        XCTAssertEqual(HealthExportContract.normalizeActiveKcal(30_001), .exceededMax)
    }

    func testSleepAggregationMergesOverlapsAndSplitsAcrossMidnight() {
        let calendar = HealthExportContract.gregorianCalendar(timeZone: utc)
        let windowDates = HealthExportContract.dateWindow(
            endingOn: makeUTCDate(year: 2026, month: 12, day: 30),
            calendar: calendar
        )

        // Two overlapping recordings spanning 23:30 on Dec 29 to 07:00 on Dec 30.
        let intervals = [
            SleepInterval(
                start: makeUTCDate(year: 2026, month: 12, day: 29, hour: 23, minute: 30),
                end: makeUTCDate(year: 2026, month: 12, day: 30, hour: 6, minute: 0)
            ),
            SleepInterval(
                start: makeUTCDate(year: 2026, month: 12, day: 29, hour: 23, minute: 45),
                end: makeUTCDate(year: 2026, month: 12, day: 30, hour: 7, minute: 0)
            ),
            // Inverted interval ignored
            SleepInterval(
                start: makeUTCDate(year: 2026, month: 12, day: 28, hour: 5),
                end: makeUTCDate(year: 2026, month: 12, day: 28, hour: 4)
            ),
        ]

        let result = HealthExportContract.aggregateSleepMinutesByDay(
            intervals: intervals,
            windowDates: windowDates,
            calendar: calendar
        )

        XCTAssertTrue(result.outOfRangeDates.isEmpty)
        XCTAssertEqual(result.minutesByDate["2026-12-29"], 30)
        XCTAssertEqual(result.minutesByDate["2026-12-30"], 420)
        XCTAssertNil(result.minutesByDate["2026-12-28"])
    }

    func testSleepAggregationHandlesDSTSpringForward() {
        let nyTimeZone = TimeZone(identifier: "America/New_York")!
        let calendar = HealthExportContract.gregorianCalendar(timeZone: nyTimeZone)
        let springForwardDay = calendar.date(
            from: DateComponents(calendar: calendar, timeZone: nyTimeZone, year: 2026, month: 3, day: 8, hour: 12)
        )!
        let windowDates = HealthExportContract.dateWindow(endingOn: springForwardDay, calendar: calendar)

        // 01:00 EST to 04:00 EDT on 2026-03-08 is 2 elapsed hours (120 min), not 3.
        let start = calendar.date(
            from: DateComponents(calendar: calendar, timeZone: nyTimeZone, year: 2026, month: 3, day: 8, hour: 1)
        )!
        let end = calendar.date(
            from: DateComponents(calendar: calendar, timeZone: nyTimeZone, year: 2026, month: 3, day: 8, hour: 4)
        )!

        let result = HealthExportContract.aggregateSleepMinutesByDay(
            intervals: [SleepInterval(start: start, end: end)],
            windowDates: windowDates,
            calendar: calendar
        )
        XCTAssertEqual(result.minutesByDate["2026-03-08"], 120)
    }

    func testBuildPayloadAndValidationMatchHealthImportSchema() {
        let calendar = HealthExportContract.gregorianCalendar(timeZone: utc)
        let windowDates = HealthExportContract.dateWindow(
            endingOn: makeUTCDate(year: 2026, month: 12, day: 30),
            calendar: calendar
        )

        let preview = HealthExportContract.buildPreviewDays(
            windowDates: windowDates,
            stepsByDate: ["2026-12-24": 8420],
            sleepMinutesByDate: ["2026-12-30": 450],
            activeKcalByDate: ["2026-12-24": 310],
            calendar: calendar
        )
        XCTAssertEqual(preview.count, 7)

        let payload = HealthExportContract.buildExportPayload(previewDays: preview)
        XCTAssertEqual(payload.version, 1)
        XCTAssertEqual(payload.source, "Apple Health")
        XCTAssertEqual(payload.days.count, 2)
        XCTAssertTrue(payload.validationIssues(encodedByteCount: HealthExportJSONSerializer.encodeUTF8(payload).count).isEmpty)

        let emptyPayload = HealthExportPayload(days: [])
        XCTAssertFalse(emptyPayload.validationIssues().isEmpty)

        let duplicatePayload = HealthExportPayload(days: [
            DailyHealthMetric(date: "2026-12-30", steps: 100),
            DailyHealthMetric(date: "2026-12-30", steps: 200),
        ])
        XCTAssertTrue(duplicatePayload.validationIssues().contains { $0.contains("Duplicate") })

        let invalidDatePayload = HealthExportPayload(days: [
            DailyHealthMetric(date: "2026-02-30", steps: 100),
        ])
        XCTAssertTrue(invalidDatePayload.validationIssues().contains { $0.contains("Invalid calendar date") })
    }

    func testSerializerProducesExactContractAndOmitsNilFields() {
        let payload = HealthExportPayload(days: [
            DailyHealthMetric(date: "2026-12-24", steps: 8420, activeKcal: 310),
            DailyHealthMetric(date: "2026-12-30", sleepMinutes: 450),
        ])

        let compact = HealthExportJSONSerializer.encode(payload, pretty: false)
        XCTAssertEqual(
            compact,
            #"{"version":1,"source":"Apple Health","days":[{"date":"2026-12-24","steps":8420,"activeKcal":310},{"date":"2026-12-30","sleepMinutes":450}]}"#
        )
        XCTAssertFalse(compact.contains("null"))

        let pretty = HealthExportJSONSerializer.encode(payload, pretty: true)
        let expectedPretty = """
        {
          "version": 1,
          "source": "Apple Health",
          "days": [
            {
              "date": "2026-12-24",
              "steps": 8420,
              "activeKcal": 310
            },
            {
              "date": "2026-12-30",
              "sleepMinutes": 450
            }
          ]
        }

        """
        XCTAssertEqual(pretty, expectedPretty)
    }

    func testQuoteJSONEscapesSpecialCharacters() {
        XCTAssertEqual(
            HealthExportJSONSerializer.quoteJSON("a\"b\\c\n\t\u{07}"),
            #""a\"b\\c\n\t\u0007""#
        )
    }

    func testSuggestedFileNamesUseISODate() {
        let calendar = HealthExportContract.gregorianCalendar(timeZone: utc)
        let today = makeUTCDate(year: 2026, month: 12, day: 30)
        XCTAssertEqual(
            HealthExportContract.suggestedFileBaseName(endingOn: today, calendar: calendar),
            "geez-squad-apple-health-2026-12-30"
        )
        XCTAssertEqual(
            HealthExportContract.suggestedFileName(endingOn: today, calendar: calendar),
            "geez-squad-apple-health-2026-12-30.json"
        )
    }
}
