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

    // Opt-in automatic daily totals sync state (off by default).
    @Published var pairingInput: String = ""
    @Published var syncConsentAccepted: Bool = false
    @Published private(set) var isSyncEnabled: Bool = false
    @Published private(set) var isSyncConfigured: Bool = false
    @Published private(set) var syncHostDisplay: String = ""
    @Published private(set) var syncDestinationDisplay: String = ""
    @Published private(set) var isSyncBusy: Bool = false
    @Published private(set) var lastSyncedAt: Date?
    @Published private(set) var syncStatusMessage: String?
    @Published private(set) var syncErrorMessage: String?
    @Published private(set) var backgroundDeliveryNote: String?
    @Published private(set) var hasPendingCredentialDeletion: Bool = false

    private let reader: HealthKitDataReader
    private let credentialStore: HealthSyncCredentialStore
    private let syncClient: HealthSyncClient
    private var hasLoadedSyncState = false
    private var syncGeneration: UInt64 = 0
    private var activeSyncToken: UUID?
    private var activeBusyToken: UUID?
    private var lastSyncAttemptAt: Date?

    private static let automaticSyncMinInterval: TimeInterval = 60
    private static let failedAttemptMinInterval: TimeInterval = 15

    init(
        reader: HealthKitDataReader = HealthKitDataReader(),
        credentialStore: HealthSyncCredentialStore = KeychainHealthSyncCredentialStore(),
        syncClient: HealthSyncClient = HealthSyncClient()
    ) {
        self.reader = reader
        self.credentialStore = credentialStore
        self.syncClient = syncClient
    }

    var pairingDestinationPreview: String? {
        HealthSyncParser.previewDestination(from: pairingInput)
    }

    var canEnableSync: Bool {
        isHealthAvailable &&
            !isSyncBusy &&
            syncConsentAccepted &&
            !pairingInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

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

    /// Runs on app launch and foreground resume.
    /// When automatic sync is off (default), performs only the availability check.
    /// When opted in and paired, ensures background observers are registered and runs a throttled sync.
    func handleAppOpenOrResume() async {
        await refreshAvailabilityOnly()
        loadSyncStateIfNeeded()
        guard isSyncEnabled, isSyncConfigured, isHealthAvailable else {
            return
        }
        await registerBackgroundObserversIfEnabled()
        guard isSyncEnabled, isSyncConfigured, isHealthAvailable else {
            return
        }
        await performAutomaticSync(reason: .openOrResume, ignoreThrottle: false)
    }

    /// Registers `HKObserverQuery` background delivery on cold/background launch only if already opted in.
    func registerBackgroundObserversIfEnabled() async {
        loadSyncStateIfNeeded()
        guard isSyncEnabled, isSyncConfigured,
              let stored = credentialStore.load(),
              stored.isEnabled,
              stored.endpointURL != nil,
              HealthSyncParser.isValidToken(stored.token) else {
            return
        }
        guard HealthKitDataReader.isHealthDataAvailable() else {
            backgroundDeliveryNote = "Background delivery is unavailable on this device."
            return
        }
        let generation = syncGeneration
        let status = await reader.enableBackgroundDelivery { [weak self] in
            await self?.handleBackgroundHealthUpdate()
        }
        guard isSyncSessionCurrent(
            generation: generation,
            endpoint: stored.endpoint,
            token: stored.token
        ) else {
            return
        }
        backgroundDeliveryNote = describeBackgroundStatus(status)
    }

    /// Opt-in pairing flow: validates consent and pasted `https://host/api/health-sync#CODE`,
    /// exchanges the code for a token via POST #1, saves it in Keychain, registers background delivery,
    /// and then uploads aggregated daily totals via a separate POST #2.
    func enableAndPairSync() async {
        guard !isSyncBusy else { return }
        syncErrorMessage = nil
        syncStatusMessage = nil

        guard isHealthAvailable else {
            syncErrorMessage = "Apple Health is not available on this device."
            return
        }
        guard syncConsentAccepted else {
            syncErrorMessage = "Confirm consent before enabling automatic sync."
            return
        }

        let parsed: HealthSyncPairingInput
        do {
            parsed = try HealthSyncParser.parsePairingString(pairingInput)
        } catch {
            syncErrorMessage = error.localizedDescription
            return
        }

        syncGeneration &+= 1
        let generation = syncGeneration
        let busyToken = UUID()
        activeBusyToken = busyToken
        isSyncBusy = true
        defer {
            if activeBusyToken == busyToken {
                activeBusyToken = nil
                isSyncBusy = false
            }
        }

        let token: String
        do {
            token = try await syncClient.pair(
                endpointURL: parsed.endpointURL,
                pairingCode: parsed.pairingCode
            )
        } catch {
            guard generation == syncGeneration else { return }
            syncErrorMessage = error.localizedDescription
            return
        }

        guard generation == syncGeneration else { return }

        let state = StoredHealthSyncState(
            endpoint: parsed.endpointURL.absoluteString,
            token: token,
            isEnabled: true,
            lastSyncedAt: nil
        )
        do {
            try credentialStore.save(state)
        } catch {
            guard generation == syncGeneration else { return }
            syncErrorMessage = error.localizedDescription
            return
        }

        // Immediately clear the pasted pairing string (containing the one-time code) from memory.
        pairingInput = ""
        hasPendingCredentialDeletion = false
        applyStoredState(state)
        hasLoadedSyncState = true

        if requestStatus == .shouldRequest || requestStatus == .unknown {
            try? await reader.requestReadAuthorization()
            let updatedStatus = await reader.authorizationRequestStatus()
            guard isSyncSessionCurrent(
                generation: generation,
                endpoint: state.endpoint,
                token: state.token
            ) else {
                return
            }
            requestStatus = updatedStatus
        }

        let bgStatus = await reader.enableBackgroundDelivery { [weak self] in
            await self?.handleBackgroundHealthUpdate()
        }
        guard isSyncSessionCurrent(
            generation: generation,
            endpoint: state.endpoint,
            token: state.token
        ) else {
            return
        }
        backgroundDeliveryNote = describeBackgroundStatus(bgStatus)

        await performAutomaticSync(reason: .paired, ignoreThrottle: true)
    }

    /// User-triggered automatic sync using the already saved bearer token.
    func syncNow() async {
        loadSyncStateIfNeeded()
        guard isSyncEnabled, isSyncConfigured else { return }
        syncErrorMessage = nil
        syncStatusMessage = nil
        await performAutomaticSync(reason: .manual, ignoreThrottle: true)
    }

    /// Disables automatic sync, deletes the Keychain credentials, and stops background delivery.
    func disableSync() async {
        syncGeneration &+= 1
        let generation = syncGeneration
        activeSyncToken = nil
        isSyncEnabled = false
        isSyncConfigured = false
        syncHostDisplay = ""
        syncDestinationDisplay = ""
        syncConsentAccepted = false
        pairingInput = ""
        lastSyncedAt = nil
        lastSyncAttemptAt = nil
        backgroundDeliveryNote = nil
        hasLoadedSyncState = true

        let clearError: Error?
        do {
            try credentialStore.clear()
            clearError = nil
        } catch {
            clearError = error
        }

        await reader.disableBackgroundDelivery()

        guard generation == syncGeneration else { return }
        if let clearError {
            hasPendingCredentialDeletion = true
            syncStatusMessage = nil
            syncErrorMessage = "\(clearError.localizedDescription) Automatic sync is turned off for this session and background delivery was stopped."
        } else {
            hasPendingCredentialDeletion = false
            syncErrorMessage = nil
            syncStatusMessage = "Automatic sync disabled. Saved token removed from Keychain."
        }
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

    private enum SyncTrigger {
        case paired
        case manual
        case openOrResume
        case background
    }

    private func loadSyncStateIfNeeded() {
        guard !hasLoadedSyncState else { return }
        hasLoadedSyncState = true
        if let stored = credentialStore.load(),
           stored.isEnabled,
           stored.endpointURL != nil,
           HealthSyncParser.isValidToken(stored.token) {
            applyStoredState(stored)
        } else {
            isSyncEnabled = false
            isSyncConfigured = false
            syncHostDisplay = ""
            syncDestinationDisplay = ""
            lastSyncedAt = nil
        }
    }

    private func applyStoredState(_ state: StoredHealthSyncState) {
        isSyncEnabled = state.isEnabled
        isSyncConfigured = state.endpointURL != nil && HealthSyncParser.isValidToken(state.token)
        syncHostDisplay = state.displayHost
        syncDestinationDisplay = state.displayDestination
        lastSyncedAt = state.lastSyncedAt
    }

    private func isSyncSessionCurrent(
        generation: UInt64,
        endpoint: String,
        token: String
    ) -> Bool {
        guard generation == syncGeneration, isSyncEnabled, isSyncConfigured else {
            return false
        }
        guard let current = credentialStore.load(),
              current.isEnabled,
              current.endpoint == endpoint,
              current.token == token,
              current.endpointURL != nil,
              HealthSyncParser.isValidToken(current.token) else {
            return false
        }
        return true
    }

    private func handleBackgroundHealthUpdate() async {
        loadSyncStateIfNeeded()
        guard isSyncEnabled, isSyncConfigured else { return }
        await performAutomaticSync(reason: .background, ignoreThrottle: false)
    }

    private func performAutomaticSync(reason: SyncTrigger, ignoreThrottle: Bool) async {
        guard activeSyncToken == nil else { return }
        guard let stored = credentialStore.load(),
              stored.isEnabled,
              let endpointURL = stored.endpointURL,
              HealthSyncParser.isValidToken(stored.token) else {
            isSyncEnabled = false
            isSyncConfigured = false
            syncHostDisplay = ""
            syncDestinationDisplay = ""
            lastSyncedAt = nil
            return
        }

        let generation = syncGeneration
        let expectedEndpoint = stored.endpoint
        let expectedToken = stored.token

        let now = Date()
        if !ignoreThrottle {
            if let lastSynced = stored.lastSyncedAt, now.timeIntervalSince(lastSynced) < Self.automaticSyncMinInterval {
                return
            }
            if let lastAttempt = lastSyncAttemptAt, now.timeIntervalSince(lastAttempt) < Self.failedAttemptMinInterval {
                return
            }
        }

        let syncToken = UUID()
        activeSyncToken = syncToken
        lastSyncAttemptAt = now

        let busyToken: UUID?
        if reason == .manual || reason == .openOrResume {
            let token = UUID()
            busyToken = token
            activeBusyToken = token
            isSyncBusy = true
        } else {
            busyToken = nil
        }

        defer {
            if activeSyncToken == syncToken {
                activeSyncToken = nil
            }
            if let busyToken, activeBusyToken == busyToken {
                activeBusyToken = nil
                isSyncBusy = false
            }
        }

        let readResult: HealthWeekReadResult
        do {
            readResult = try await reader.readLastWeek(endingOn: now, timeZone: .current)
        } catch HealthKitReaderError.databaseInaccessible {
            guard isSyncSessionCurrent(
                generation: generation,
                endpoint: expectedEndpoint,
                token: expectedToken
            ) else {
                return
            }
            if reason == .manual || reason == .paired {
                syncErrorMessage = "Unlock your device and try again. Apple Health cannot be read while locked."
            }
            return
        } catch {
            guard isSyncSessionCurrent(
                generation: generation,
                endpoint: expectedEndpoint,
                token: expectedToken
            ) else {
                return
            }
            if reason == .manual || reason == .paired {
                syncErrorMessage = error.localizedDescription
            }
            return
        }

        guard isSyncSessionCurrent(
            generation: generation,
            endpoint: expectedEndpoint,
            token: expectedToken
        ) else {
            return
        }

        guard !readResult.payload.days.isEmpty else {
            syncErrorMessage = nil
            if reason == .paired {
                syncStatusMessage = "Paired. Waiting for recorded Apple Health totals before syncing."
            } else if reason == .manual {
                syncStatusMessage = "No recorded totals found in the last 7 days, so nothing was sent."
            }
            return
        }

        let body = HealthExportJSONSerializer.encodeUTF8(readResult.payload, pretty: false)
        let issues = readResult.payload.validationIssues(encodedByteCount: body.count)
        guard issues.isEmpty else {
            if reason == .manual || reason == .paired {
                syncErrorMessage = issues.first
            }
            return
        }

        do {
            let outcome = try await syncClient.upload(
                endpointURL: endpointURL,
                token: expectedToken,
                healthFileJSON: body
            )
            guard isSyncSessionCurrent(
                generation: generation,
                endpoint: expectedEndpoint,
                token: expectedToken
            ) else {
                return
            }
            switch outcome {
            case .success:
                let syncedAt = Date()
                let updated = StoredHealthSyncState(
                    endpoint: expectedEndpoint,
                    token: expectedToken,
                    isEnabled: true,
                    lastSyncedAt: syncedAt
                )
                try? credentialStore.save(updated)
                lastSyncedAt = syncedAt
                syncErrorMessage = nil
                syncStatusMessage = reason == .paired
                    ? "Paired and synced \(readResult.payload.days.count) day\(readResult.payload.days.count == 1 ? "" : "s") of daily totals."
                    : "Synced \(readResult.payload.days.count) day\(readResult.payload.days.count == 1 ? "" : "s") of daily totals."
            case .unauthorized:
                await forgetTokenAfterUnauthorized()
            }
        } catch {
            guard isSyncSessionCurrent(
                generation: generation,
                endpoint: expectedEndpoint,
                token: expectedToken
            ) else {
                return
            }
            if reason == .paired {
                syncStatusMessage = "Paired, but the initial sync did not finish. It will retry on resume."
                syncErrorMessage = error.localizedDescription
            } else if reason == .manual || reason == .openOrResume {
                syncErrorMessage = error.localizedDescription
            }
        }
    }

    private func forgetTokenAfterUnauthorized() async {
        syncGeneration &+= 1
        let generation = syncGeneration
        activeSyncToken = nil
        isSyncEnabled = false
        isSyncConfigured = false
        syncHostDisplay = ""
        syncDestinationDisplay = ""
        syncConsentAccepted = false
        lastSyncedAt = nil
        lastSyncAttemptAt = nil
        backgroundDeliveryNote = nil
        hasLoadedSyncState = true

        let clearError: Error?
        do {
            try credentialStore.clear()
            clearError = nil
        } catch {
            clearError = error
        }

        await reader.disableBackgroundDelivery()

        guard generation == syncGeneration else { return }
        syncStatusMessage = nil
        if let clearError {
            hasPendingCredentialDeletion = true
            syncErrorMessage = "The server rejected the saved token (401) and automatic sync was turned off. \(clearError.localizedDescription)"
        } else {
            hasPendingCredentialDeletion = false
            syncErrorMessage = "The server rejected the saved token (401). Token removed and automatic sync turned off. Paste a new pairing link to reconnect."
        }
    }

    private func describeBackgroundStatus(_ status: HealthKitBackgroundDeliveryStatus) -> String {
        switch status {
        case .active:
            return "HealthKit background delivery is active (hourly, subject to iOS throttling and device unlock)."
        case .partial(let enabledCount, let totalCount):
            return "HealthKit background delivery active for \(enabledCount) of \(totalCount) categories. Foreground open/resume sync stays active."
        case .unavailable:
            return "HealthKit background delivery is unavailable on this device. Sync runs when you open or resume the app."
        case .failed:
            return "Could not enable HealthKit background delivery right now. Sync still runs when you open or resume the app."
        }
    }
}
