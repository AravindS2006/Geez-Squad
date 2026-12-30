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

                Section("Read-only & offline guarantee") {
                    Text("This app requests zero write permissions, zero background delivery entitlements, and zero tracking or analytics SDKs.")
                    Text("No data is sent over the network. Your 7-day summary stays in memory for preview until you explicitly tap Save JSON file and pick a destination in Apple's Files sheet.")
                    Text("Data is never written to logs, UserDefaults, or iCloud automatically.")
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
