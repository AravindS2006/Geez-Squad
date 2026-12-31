import SwiftUI
import UniformTypeIdentifiers

struct ContentView: View {
    @ObservedObject var viewModel: HealthExportViewModel
    @Environment(\.scenePhase) private var scenePhase
    @State private var isShowingPrivacy = false
    @State private var isJSONExpanded = false

    private static let timeFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateStyle = .none
        formatter.timeStyle = .short
        return formatter
    }()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    privacyBanner
                    actionsSection
                    autoSyncSection

                    if let errorMessage = viewModel.errorMessage {
                        BannerCard(
                            systemImage: "exclamationmark.triangle.fill",
                            tint: .red,
                            text: errorMessage
                        )
                    }

                    ForEach(viewModel.warnings, id: \.self) { warning in
                        BannerCard(
                            systemImage: "info.circle.fill",
                            tint: .orange,
                            text: warning
                        )
                    }

                    if let statusMessage = viewModel.statusMessage {
                        BannerCard(
                            systemImage: "checkmark.shield.fill",
                            tint: .accentColor,
                            text: statusMessage
                        )
                    }

                    if viewModel.hasPreview {
                        previewTableSection
                        validationSection
                        jsonPreviewSection
                        exportSection
                    }
                }
                .padding(16)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Geez Squad Health")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        isShowingPrivacy = true
                    } label: {
                        Label("Privacy", systemImage: "hand.raised")
                    }
                    .frame(minHeight: 44)
                }
            }
            .sheet(isPresented: $isShowingPrivacy) {
                PrivacyInfoView()
            }
            .fileExporter(
                isPresented: $viewModel.isShowingExporter,
                document: viewModel.exportDocument,
                contentType: .json,
                defaultFilename: viewModel.suggestedFileBaseName
            ) { result in
                viewModel.handleExportResult(result)
            }
            .task {
                await viewModel.handleAppOpenOrResume()
            }
            .onChange(of: scenePhase) { _, newPhase in
                if newPhase == .active {
                    Task {
                        await viewModel.handleAppOpenOrResume()
                    }
                }
            }
        }
    }

    private var privacyBanner: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "lock.shield.fill")
                    .foregroundStyle(Color.accentColor)
                    .accessibilityHidden(true)
                Text("Read-only & on-device")
                    .font(.headline)
            }
            Text("Reads daily steps, sleep, and active energy for the last 7 local calendar days. Manual JSON export stays offline. Optional automatic daily sync is off by default until you pair and consent.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Button("View permissions & privacy details") {
                isShowingPrivacy = true
            }
            .font(.subheadline.weight(.medium))
            .frame(minHeight: 44, alignment: .leading)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private var actionsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            if !viewModel.isHealthAvailable {
                BannerCard(
                    systemImage: "heart.slash.fill",
                    tint: .red,
                    text: "Apple Health is not available on this device."
                )
            } else {
                Text("Apple Health status")
                    .font(.headline)

                Text(statusHintText)
                    .font(.footnote)
                    .foregroundStyle(.secondary)

                if viewModel.requestStatus == .shouldRequest || viewModel.requestStatus == .unknown {
                    Button {
                        Task { await viewModel.requestAccessAndRead() }
                    } label: {
                        Label("Allow Apple Health access", systemImage: "heart.text.square")
                            .frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(viewModel.isBusy)
                }

                if viewModel.requestStatus == .unnecessary {
                    Button {
                        Task { await viewModel.readLastWeek() }
                    } label: {
                        readWeekButtonLabel
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(viewModel.isBusy)
                } else {
                    Button {
                        Task { await viewModel.readLastWeek() }
                    } label: {
                        readWeekButtonLabel
                    }
                    .buttonStyle(.bordered)
                    .disabled(viewModel.isBusy)
                }

                if viewModel.hasPreview {
                    Button(role: .destructive) {
                        viewModel.clearPreview()
                    } label: {
                        Text("Clear preview")
                            .frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .buttonStyle(.bordered)
                    .disabled(viewModel.isBusy)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private var autoSyncSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text("Automatic daily sync")
                    .font(.headline)
                Spacer()
                Text(viewModel.isSyncEnabled && viewModel.isSyncConfigured ? "On" : "Off")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(viewModel.isSyncEnabled && viewModel.isSyncConfigured ? Color.accentColor : .secondary)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(
                        (viewModel.isSyncEnabled && viewModel.isSyncConfigured ? Color.accentColor : Color.secondary)
                            .opacity(0.14)
                    )
                    .clipShape(Capsule())
            }

            if viewModel.isSyncEnabled && viewModel.isSyncConfigured {
                let destination = viewModel.syncDestinationDisplay.isEmpty
                    ? viewModel.syncHostDisplay
                    : viewModel.syncDestinationDisplay
                Text("Syncs your last 7 days of aggregated totals over HTTPS to \(destination) when you open or resume the app and during HealthKit background updates where supported.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .textSelection(.enabled)

                if let lastSyncedAt = viewModel.lastSyncedAt {
                    Text("Last synced \(Self.timeFormatter.string(from: lastSyncedAt))")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    Text("Not synced yet.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                if let note = viewModel.backgroundDeliveryNote {
                    Text(note)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                if let syncError = viewModel.syncErrorMessage {
                    BannerCard(
                        systemImage: "exclamationmark.triangle.fill",
                        tint: .red,
                        text: syncError
                    )
                }

                if let syncStatus = viewModel.syncStatusMessage {
                    BannerCard(
                        systemImage: "checkmark.circle.fill",
                        tint: .accentColor,
                        text: syncStatus
                    )
                }

                Button {
                    Task { await viewModel.syncNow() }
                } label: {
                    HStack(spacing: 8) {
                        if viewModel.isSyncBusy {
                            ProgressView()
                                .controlSize(.small)
                        } else {
                            Image(systemName: "arrow.triangle.2.circlepath")
                        }
                        Text("Sync now")
                    }
                    .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .disabled(viewModel.isSyncBusy || !viewModel.isHealthAvailable)

                Button(role: .destructive) {
                    Task { await viewModel.disableSync() }
                } label: {
                    Text("Disable & remove token")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.bordered)
                .disabled(viewModel.isSyncBusy)
            } else {
                Text("Optional and off by default. Paste the pairing link from Geez Squad (`https://host/api/health-sync#CODE`) to send only aggregated steps, sleep minutes, and active energy over HTTPS with no redirects. Manual JSON export below always remains available.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)

                SecureField("https://host/api/health-sync#CODE", text: $viewModel.pairingInput)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                    .textFieldStyle(.roundedBorder)
                    .frame(minHeight: 44)
                    .accessibilityLabel("Pairing link")

                Text("Hidden on screen and cleared from memory right after pairing. The issued bearer token is stored only in this device's Keychain.")
                    .font(.caption)
                    .foregroundStyle(.secondary)

                if let destination = viewModel.pairingDestinationPreview {
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: "network")
                            .foregroundStyle(Color.accentColor)
                            .accessibilityHidden(true)
                        Text("Destination: \(destination)")
                            .font(.caption.monospaced())
                            .foregroundStyle(.primary)
                            .textSelection(.enabled)
                    }
                }

                Toggle(isOn: $viewModel.syncConsentAccepted) {
                    if let destination = viewModel.pairingDestinationPreview {
                        Text("I consent to send my last 7 days of aggregated steps, sleep minutes, and active energy to \(destination) on open, resume, and HealthKit background updates.")
                            .font(.footnote)
                    } else {
                        Text("I consent to send my last 7 days of aggregated steps, sleep minutes, and active energy to this HTTPS endpoint on open, resume, and HealthKit background updates.")
                            .font(.footnote)
                    }
                }
                .frame(minHeight: 44)

                if viewModel.hasPendingCredentialDeletion {
                    Button(role: .destructive) {
                        Task { await viewModel.disableSync() }
                    } label: {
                        Text("Retry removing saved token")
                            .frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .buttonStyle(.bordered)
                    .disabled(viewModel.isSyncBusy)
                }

                if let syncError = viewModel.syncErrorMessage {
                    BannerCard(
                        systemImage: "exclamationmark.triangle.fill",
                        tint: .red,
                        text: syncError
                    )
                }

                if let syncStatus = viewModel.syncStatusMessage {
                    BannerCard(
                        systemImage: "checkmark.circle.fill",
                        tint: .accentColor,
                        text: syncStatus
                    )
                }

                Button {
                    Task { await viewModel.enableAndPairSync() }
                } label: {
                    HStack(spacing: 8) {
                        if viewModel.isSyncBusy {
                            ProgressView()
                                .controlSize(.small)
                        } else {
                            Image(systemName: "link.badge.plus")
                        }
                        Text("Pair & enable automatic sync")
                    }
                    .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .disabled(!viewModel.canEnableSync)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private var readWeekButtonLabel: some View {
        HStack(spacing: 8) {
            if viewModel.isBusy {
                ProgressView()
                    .controlSize(.small)
            } else {
                Image(systemName: viewModel.hasPreview ? "arrow.clockwise" : "calendar")
            }
            Text(viewModel.hasPreview ? "Refresh last 7 days" : "Read last 7 days")
        }
        .frame(maxWidth: .infinity, minHeight: 44)
    }

    private var statusHintText: String {
        switch viewModel.requestStatus {
        case .shouldRequest:
            return "Tap below to choose which read-only categories to share with this app."
        case .unnecessary:
            return "You have already seen the Apple Health prompt. Apple hides individual read toggles, so update them in Settings → Health → Data Access & Devices."
        case .unknown:
            return "Read-only access for Steps, Sleep, and Active Energy. Nothing is read until you tap a button."
        @unknown default:
            return "Read-only access for Steps, Sleep, and Active Energy."
        }
    }

    private var previewTableSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text("7-day preview")
                    .font(.headline)
                Spacer()
                if let lastReadAt = viewModel.lastReadAt {
                    Text("Read \(Self.timeFormatter.string(from: lastReadAt))")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            if !viewModel.windowLabel.isEmpty {
                Text("\(viewModel.windowLabel) · \(viewModel.exportableDayCount) of 7 days included in JSON")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            VStack(spacing: 0) {
                HStack {
                    Text("Date")
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text("Steps")
                        .frame(width: 68, alignment: .trailing)
                    Text("Sleep")
                        .frame(width: 64, alignment: .trailing)
                    Text("kcal")
                        .frame(width: 56, alignment: .trailing)
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
                .padding(.vertical, 8)

                Divider()

                ForEach(viewModel.previewDays) { day in
                    HStack {
                        Text(day.date)
                            .font(.subheadline.monospacedDigit())
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text(formatSteps(day.steps))
                            .font(.subheadline.monospacedDigit())
                            .foregroundStyle(day.steps == nil ? .secondary : .primary)
                            .frame(width: 68, alignment: .trailing)
                        Text(formatSleep(day.sleepMinutes))
                            .font(.subheadline.monospacedDigit())
                            .foregroundStyle(day.sleepMinutes == nil ? .secondary : .primary)
                            .frame(width: 64, alignment: .trailing)
                        Text(formatKcal(day.activeKcal))
                            .font(.subheadline.monospacedDigit())
                            .foregroundStyle(day.activeKcal == nil ? .secondary : .primary)
                            .frame(width: 56, alignment: .trailing)
                    }
                    .padding(.vertical, 10)
                    .accessibilityElement(children: .combine)

                    if day.id != viewModel.previewDays.last?.id {
                        Divider()
                    }
                }
            }

            Text("Absent metrics show — and are omitted from the JSON file. Empty days are omitted so Geez Squad never receives invented zeros.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    @ViewBuilder
    private var validationSection: some View {
        if !viewModel.validationIssues.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Label("Cannot export yet", systemImage: "xmark.octagon.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.red)
                ForEach(viewModel.validationIssues, id: \.self) { issue in
                    Text("• \(issue)")
                        .font(.footnote)
                        .foregroundStyle(.primary)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.red.opacity(0.1))
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
    }

    private var jsonPreviewSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            DisclosureGroup(isExpanded: $isJSONExpanded) {
                ScrollView(.horizontal, showsIndicators: true) {
                    Text(viewModel.encodedJSON)
                        .font(.caption.monospaced())
                        .textSelection(.enabled)
                        .padding(12)
                }
                .background(Color(.tertiarySystemGroupedBackground))
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .padding(.top, 8)
            } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Preview JSON file")
                        .font(.headline)
                    Text("\(viewModel.encodedByteCount) bytes · max \(HealthExportContract.maxFileBytes) bytes · source: \"Apple Health\"")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .frame(minHeight: 44, alignment: .leading)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private var exportSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                viewModel.prepareExport()
            } label: {
                Label("Save JSON file", systemImage: "square.and.arrow.down")
                    .frame(maxWidth: .infinity, minHeight: 48)
            }
            .buttonStyle(.borderedProminent)
            .disabled(!viewModel.canExport)

            Text("Suggested file: \(viewModel.suggestedFileBaseName).json")
                .font(.caption)
                .foregroundStyle(.secondary)

            Text("Import this file in Geez Squad under Phone activity → Manage activity → Save privately.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func formatSteps(_ value: Int?) -> String {
        guard let value else { return "—" }
        return value.formatted(.number)
    }

    private func formatSleep(_ minutes: Int?) -> String {
        guard let minutes else { return "—" }
        return "\(minutes / 60)h \(minutes % 60)m"
    }

    private func formatKcal(_ value: Int?) -> String {
        guard let value else { return "—" }
        return value.formatted(.number)
    }
}

private struct BannerCard: View {
    let systemImage: String
    let tint: Color
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: systemImage)
                .foregroundStyle(tint)
                .accessibilityHidden(true)
            Text(text)
                .font(.footnote)
                .foregroundStyle(.primary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tint.opacity(0.12))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

#Preview {
    ContentView(viewModel: HealthExportViewModel())
}
