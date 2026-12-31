import SwiftUI

struct PrivacyInfoView: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section("What this app reads") {
                    ScopeRow(
                        systemImage: "figure.walk",
                        title: "Steps (HKQuantityType.stepCount)",
                        detail: "Daily cumulative totals for the last 7 local calendar days, including today."
                    )
                    ScopeRow(
                        systemImage: "bed.double.fill",
                        title: "Sleep (HKCategoryType.sleepAnalysis)",
                        detail: "Asleep stages only (excludes In Bed and Awake). Overlapping intervals from multiple devices are merged and split at local midnight, floored to whole minutes."
                    )
                    ScopeRow(
                        systemImage: "flame.fill",
                        title: "Active energy (HKQuantityType.activeEnergyBurned)",
                        detail: "Daily cumulative active kilocalories rounded to whole numbers for the last 7 local calendar days."
                    )
                }

                Section("Manual offline export & opt-in automatic sync") {
                    Text("This app requests zero write permissions and zero tracking or analytics SDKs.")
                    Text("Manual export stays completely offline: your 7-day summary stays in memory until you tap Save JSON file and choose a destination in Apple's Files sheet.")
                    Text("Optional automatic daily sync is off by default. It activates only after you paste a pairing link (https://host/api/health-sync#CODE) and explicitly check the consent toggle.")
                    Text("When enabled, it sends a one-time pairing POST with the code after #, stores only the issued bearer token and HTTPS endpoint in this device's Keychain (AfterFirstUnlockThisDeviceOnly), blocks all HTTP redirects, and uploads the same aggregated daily totals (version, source, days) on open, resume, and HealthKit background delivery where supported.")
                    Text("Background delivery uses read-only HKObserverQuery registrations with hourly frequency only while automatic sync is on, and stops immediately when you turn sync off or if the server returns HTTP 401 (which deletes the saved token).")
                    Text("Health data, pairing codes, tokens, and endpoint URLs are never written to logs, UserDefaults, or iCloud automatically.")
                }

                Section("Honest empty values & Apple Health privacy") {
                    Text("Missing values appear as — in the preview and are omitted from the JSON file instead of inventing zeros.")
                    Text("Apple Health intentionally does not tell apps which read categories you enabled or turned off. If a metric shows —, either no samples were recorded in the window or read access for that category is off in Settings.")
                    Text("You can change or revoke access any time in iOS Settings → Health → Data Access & Devices → Geez Squad Health (or inside the Health app under your profile → Apps).")
                }

                Section("After you save the file") {
                    Text("The saved JSON file contains plain text of your selected 7-day totals. After importing it into Geez Squad (Phone activity → Manage activity → Save privately), delete the file from Files or iCloud Drive if you no longer want a copy.")
                }
            }
            .navigationTitle("Privacy & scopes")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        dismiss()
                    }
                    .frame(minHeight: 44)
                }
            }
        }
    }
}

private struct ScopeRow: View {
    let systemImage: String
    let title: String
    let detail: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: systemImage)
                .foregroundStyle(Color.accentColor)
                .frame(width: 24)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                Text(detail)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
    }
}
