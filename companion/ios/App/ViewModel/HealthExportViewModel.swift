import Foundation
import HealthKit

@MainActor
final class HealthExportViewModel: ObservableObject {
    @Published private(set) var isHealthAvailable: Bool = HealthKitDataReader.isHealthDataAvailable()
    @Published private(set) var requestStatus: HKAuthorizationRequestStatus = .unknown
    @Published private(set) var isBusy: Bool = false
    @Published private(set) var previewDays: [DailyHealthMetric] = []
    @Published private(set) var payload: HealthExportPayload?
    @Published private(set) var encodedJSON: String = ""
    @Published private(set) var encodedByteCount: Int = 0
    @Published private(set) var validationIssues: [String] = []
    @Published private(set) var warnings: [String] = []
    @Published private(set) var lastReadAt: Date?
    @Published private(set) var windowLabel: String = ""
    @Published private(set) var statusMessage: String?
    @Published private(set) var errorMessage: String?

    @Published var isShowingExporter: Bool = false
    @Published var exportDocument: HealthExportDocument?
    @Published var suggestedFileBaseName: String = HealthExportContract.suggestedFileBaseName(endingOn: Date())

    private let reader = HealthKitDataReader()

    var hasPreview: Bool {
        payload != nil
    }

    var canExport: Bool {
        !isBusy && payload != nil && validationIssues.isEmpty && !encodedJSON.isEmpty
    }

    var exportableDayCount: Int {
        payload?.days.count ?? 0
    }

    /// Checks HealthKit availability and whether Apple's permission sheet has been shown before.
    /// Does NOT trigger a permission prompt or read any health data.
    func refreshAvailabilityOnly() async {
        isHealthAvailable = HealthKitDataReader.isHealthDataAvailable()
        guard isHealthAvailable else {
            requestStatus = .unknown
            return
        }
        requestStatus = await reader.authorizationRequestStatus()
    }

    /// User-triggered permission request followed immediately by a 7-day read preview.
    func requestAccessAndRead() async {
        guard !isBusy else { return }
        isBusy = true
        errorMessage = nil
        statusMessage = nil
        defer { isBusy = false }

        do {
            try await reader.requestReadAuthorization()
            requestStatus = await reader.authorizationRequestStatus()
            try await performRead()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// User-triggered read of the last 7 local calendar days.
    func readLastWeek() async {
        guard !isBusy else { return }
        isBusy = true
        errorMessage = nil
        statusMessage = nil
        defer { isBusy = false }

        do {
            try await performRead()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func prepareExport() {
        guard canExport else { return }
        errorMessage = nil
        statusMessage = nil
        let utf8Data = Data(encodedJSON.utf8)
        exportDocument = HealthExportDocument(data: utf8Data)
        isShowingExporter = true
    }

    func handleExportResult(_ result: Result<URL, Error>) {
        exportDocument = nil
        switch result {
        case .success:
            errorMessage = nil
            statusMessage = "JSON file saved. In Geez Squad, open Phone activity → Manage activity, choose this file, select Save privately, then delete the temporary file if you no longer need it."
        case .failure(let error):
            let nsError = error as NSError
            if nsError.domain == NSCocoaErrorDomain && nsError.code == NSUserCancelledError {
                statusMessage = "Save cancelled. Nothing was written."
            } else {
                errorMessage = "Could not save the JSON file. Choose another folder and try again."
            }
        }
    }

    func clearPreview() {
        previewDays = []
        payload = nil
        encodedJSON = ""
        encodedByteCount = 0
        validationIssues = []
        warnings = []
        lastReadAt = nil
        windowLabel = ""
        statusMessage = "Preview cleared from memory."
        errorMessage = nil
        exportDocument = nil
    }

    private func performRead() async throws {
        let now = Date()
        let result = try await reader.readLastWeek(endingOn: now, timeZone: .current)
        let json = HealthExportJSONSerializer.encode(result.payload, pretty: true)
        let byteCount = json.utf8.count
        let calendar = HealthExportContract.gregorianCalendar(timeZone: .current)

        previewDays = result.previewDays
        payload = result.payload
        encodedJSON = json
        encodedByteCount = byteCount
        validationIssues = result.payload.validationIssues(encodedByteCount: byteCount)
        warnings = result.warnings
        lastReadAt = result.readAt
        suggestedFileBaseName = HealthExportContract.suggestedFileBaseName(
            endingOn: result.windowEndDate,
            calendar: calendar
        )
        let startKey = HealthExportContract.formatISODate(result.windowStartDate, calendar: calendar)
        let endKey = HealthExportContract.formatISODate(result.windowEndDate, calendar: calendar)
        windowLabel = "\(startKey) to \(endKey)"

        if result.payload.days.isEmpty {
            statusMessage = "No recorded steps, sleep, or active energy were returned. In Apple Health, missing data and turned-off read access look the same."
        } else {
            statusMessage = "Preview ready for \(result.payload.days.count) day\(result.payload.days.count == 1 ? "" : "s"). Review before saving."
        }
    }
}
