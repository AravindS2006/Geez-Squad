# Geez Squad iOS Apple Health Companion

Minimal, offline-only iOS (SwiftUI + HealthKit) companion app that reads aggregated Apple Health metrics for the last 7 local calendar days (including today), previews both the 7-day table and raw JSON on screen, and lets the user save a JSON file via Apple's system document exporter (`.fileExporter`) for manual import into the Geez Squad web dashboard.

> **Workspace note:** This repo was edited on Windows without macOS, Xcode, Swift, or XcodeGen installed, so **this project has not been generated, compiled, signed, or tested here**. Follow [Build and check steps](#build-and-check-steps) on a Mac with Xcode 16+ and XcodeGen.

## Privacy and security model

- **Offline only:** No networking code, no `URLSession` calls, no analytics, no crash-reporting SDKs, no advertising SDKs, and `App/PrivacyInfo.xcprivacy` declares `NSPrivacyTracking = false`, empty `NSPrivacyTrackingDomains`, empty `NSPrivacyCollectedDataTypes`, and empty `NSPrivacyAccessedAPITypes`.
- **Strictly read-only HealthKit scopes:** Requests read access (`toShare: []`) for only three categories:
  - `HKQuantityType(.stepCount)` (steps)
  - `HKCategoryType(.sleepAnalysis)` (asleep stages only; excludes `inBed` and `awake`)
  - `HKQuantityType(.activeEnergyBurned)` (active kilocalories)
- **No write or background entitlements:**
  - `App/GeezSquadHealthExport.entitlements` enables only `com.apple.developer.healthkit`.
  - No `com.apple.developer.healthkit.background-delivery`, no clinical records entitlement, no App Groups, no iCloud, no Push Notifications.
  - `Config/Info.plist` includes `NSHealthShareUsageDescription` and intentionally omits `NSHealthUpdateUsageDescription`, `NSHealthClinicalHealthRecordsShareUsageDescription`, `UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace`, and `NSAppTransportSecurity` exceptions.
- **User-triggered actions only:**
  - Launch and returning to foreground (`scenePhase == .active`) only check `HKHealthStore.isHealthDataAvailable()` and `statusForAuthorizationRequest(toShare:read:)`. No permission sheet is auto-launched and no health samples are silently read.
  - Permissions are requested only when the user taps **Allow Apple Health access**.
  - Health records are read only when the user taps **Read last 7 days** / **Refresh last 7 days**, or right after returning from a user-triggered permission request.
  - Data stays in memory until the user taps **Save JSON file** and chooses a destination in Apple's Files exporter sheet.
- **No logging or persistence:** The app never logs health values, JSON text, or exported file URLs, and never writes health data to `UserDefaults`, Keychain, or app storage.
- **Apple Health read-permission opacity:** By Apple design, HealthKit does not tell apps whether a read category was granted or denied. The UI and **Privacy & scopes** sheet explain that `—` means either no data was recorded or read access is turned off in **Settings → Health → Data Access & Devices**.

## JSON export contract

Matches [`src/lib/health-import.ts`](../../src/lib/health-import.ts) and the 15,000-byte upload limit in [`src/components/health-days.tsx`](../../src/components/health-days.tsx):

```json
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
```

Contract rules:

- `version`: integer `1`.
- `source`: exact string `"Apple Health"`.
- `days`: ascending array of unique local Gregorian calendar dates inside `[today - 6 days, today]` (7 days inclusive). Days with no metrics are omitted from `days[]`. Because `healthFile` requires `days.min(1)`, **Save JSON file** is disabled if 0 days contain data.
- `date`: strict ISO local date `"YYYY-MM-DD"` formatted with Gregorian calendar and `en_US_POSIX` locale.
- `steps` (optional integer, `0...250000`): daily `cumulativeSum` of `HKQuantityType(.stepCount)` in `.count()`.
- `sleepMinutes` (optional integer, `0...1440`): union-merged asleep intervals (`asleepUnspecified`, `asleepCore`, `asleepDeep`, `asleepREM`; excludes `inBed` and `awake`), clipped to local calendar day boundaries `[dayStart, nextDayStart)`, summed and floored to whole completed minutes.
- `activeKcal` (optional integer, `0...30000`): daily `cumulativeSum` of `HKQuantityType(.activeEnergyBurned)` in `.kilocalorie()`, rounded to the nearest whole integer.
- **Never invents zero:** Missing, non-finite, non-positive, and truncated/rounded-to-zero values (such as 45 seconds of sleep or `0.4` kcal) are omitted from JSON and shown as `—` in the 7-day preview table. Values exceeding the schema max bounds are omitted and surfaced as an inline warning.
- Suggested file name: `geez-squad-apple-health-YYYY-MM-DD.json` (using the window end date).
- Import limit: `HealthExportPayload.validationIssues(encodedByteCount:)` checks every schema rule plus the 15,000-byte limit before allowing export.

## File map

```text
companion/ios/
├── .gitignore
├── project.yml                                # XcodeGen spec (iOS 17.0+, Swift 5.9, HealthKit, unit test target)
├── Config/
│   └── Info.plist                             # Read-only NSHealthShareUsageDescription, no update key, no file sharing
├── App/
│   ├── GeezSquadHealthExport.entitlements     # com.apple.developer.healthkit = true only
│   ├── PrivacyInfo.xcprivacy                  # Zero tracking, zero collected data, zero required-reason APIs
│   ├── GeezSquadHealthExportApp.swift         # @main SwiftUI App entry point
│   ├── Export/
│   │   ├── HealthExportContract.swift         # Pure Foundation contract, windowing, sleep merging, validation, JSON encoder
│   │   └── HealthExportDocument.swift         # FileDocument conformance (UTType.json) for .fileExporter
│   ├── Health/
│   │   └── HealthKitDataReader.swift          # Read-only HKHealthStore actor using async query descriptors
│   ├── ViewModel/
│   │   └── HealthExportViewModel.swift        # @MainActor state machine (availability, read, preview, validate, export)
│   └── UI/
│       ├── ContentView.swift                  # Banner, actions, 7-day table, expandable JSON preview, .fileExporter
│       ├── PrivacyInfoView.swift              # In-app privacy & HealthKit scope disclosure sheet
│       └── Assets.xcassets/
│           ├── Contents.json
│           ├── AccentColor.colorset/Contents.json  # Emerald #047857 light / #34D399 dark
│           └── AppIcon.appiconset/Contents.json    # Single-size 1024×1024 slot (add PNG before release)
└── Tests/
    └── HealthExportContractTests.swift        # XCTest unit tests for windowing, DST, sleep merge, bounds, JSON contract
```

## Build and check steps

Requirements on **macOS**:

- **Xcode 16+** (with iOS 17+ Simulator runtime)
- **XcodeGen** (`brew install xcodegen`)
- For physical-device installs, an **Apple Developer account / Team ID** with HealthKit capability enabled for your bundle identifier (`com.geezsquad.healthcompanion`, or change it in `project.yml`).

1. **Generate the Xcode project:**
   ```bash
   cd companion/ios
   xcodegen generate
   ```
   (The generated `GeezSquadHealthExport.xcodeproj` is gitignored so `project.yml` remains the single source of truth.)

2. **Run unit tests on the iOS Simulator:**
   ```bash
   xcodebuild test \
     -project GeezSquadHealthExport.xcodeproj \
     -scheme GeezSquadHealthExport \
     -destination 'platform=iOS Simulator,name=iPhone 16'
   ```
   *(Replace `iPhone 16` with any available simulator from `xcrun simctl list devices available`.)*

3. **Build for the simulator (unsigned compile check):**
   ```bash
   xcodebuild build \
     -project GeezSquadHealthExport.xcodeproj \
     -scheme GeezSquadHealthExport \
     -destination 'generic/platform=iOS Simulator' \
     CODE_SIGNING_ALLOWED=NO
   ```

4. **Sign and run on an iPhone:**
   - Open `GeezSquadHealthExport.xcodeproj` in Xcode.
   - Select the **GeezSquadHealthExport** target → **Signing & Capabilities**.
   - Choose your **Team** (and optionally customize `PRODUCT_BUNDLE_IDENTIFIER` if `com.geezsquad.healthcompanion` is taken in your account).
   - Confirm **HealthKit** is enabled and **Background Delivery** / **Clinical Health Records** remain unchecked.
   - Add a 1024×1024 PNG app icon in `Assets.xcassets/AppIcon.appiconset` before archiving for TestFlight or the App Store.

5. **Manual verification checklist (Simulator or iPhone):**
   - Cold launch does **not** trigger a HealthKit permission sheet or read data.
   - Open **Privacy** in the top bar and confirm read-only scope descriptions match Apple's permission prompt.
   - In the Simulator Health app (or on a real iPhone), add sample Steps, Sleep (including an `In Bed` sample, an `Awake` sample, and overlapping asleep samples spanning midnight), and Active Energy entries across the last 7 days, leaving at least one day empty.
   - Tap **Allow Apple Health access**, grant only **Steps**, confirm Sleep and kcal display `—` and are omitted from **Preview JSON file**.
   - Enable all three categories in **Settings → Health → Data Access & Devices**, tap **Refresh last 7 days**, and confirm:
     - `In Bed` and `Awake` are excluded from sleep totals.
     - Overlapping asleep intervals are not double-counted.
     - Empty days display `—` in the table and are omitted from `days[]`.
     - If all 7 days are empty, **Save JSON file** is disabled with an explanatory message.
   - Tap **Save JSON file**, save to **On My iPhone → Downloads** (or a private folder), verify cancellation displays `"Save cancelled. Nothing was written."`, and confirm the saved JSON imports cleanly in Geez Squad under **Phone activity → Manage activity → Save privately**.
   - Confirm the file size is well under 15,000 bytes and delete the temporary JSON file afterward.

## App Store & TestFlight distribution notes

- **HealthKit & App Review:** Guideline 5.1.3 requires clear, honest usage strings, minimal scopes, a hosted privacy policy matching `PrivacyInfoView`, and zero unauthorized sharing or advertising use.
- **App Privacy nutrition label:** Because data never leaves the device unless the user explicitly exports a file via the OS Files picker, review Apple's current Health & Fitness data-collection disclosures with the hosted privacy policy before submission.
- **Device requirement:** `Config/Info.plist` includes `healthkit` under `UIRequiredDeviceCapabilities` because the app exists solely to export Apple Health data. Note that iPadOS 17+ supports HealthKit, so `TARGETED_DEVICE_FAMILY` is set to `"1,2"`.
- **Icons:** No binary PNG icon is committed; add a 1024×1024 icon (no alpha channel) before TestFlight/App Store upload.

## Choices, alternatives, and limits

### Key choices & alternatives

- **Pure Foundation `HealthExportContract` + custom RFC 8259 JSON encoder:**
  - *Why:* Deterministic key ordering, guaranteed bare integer literals, strict omission of `nil` fields, exact parity with `companion/android`, and zero third-party dependencies.
  - *Alternative:* `Codable` with `JSONEncoder` (simpler, though key order and custom validation still benefit from explicit helpers).
- **Sleep interval union merge + local midnight split:**
  - *Why:* Prevents multi-device (Apple Watch + iPhone + third-party sleep tracker) double-counting and matches the Android companion's local-calendar-day splitting behavior.
  - *Alternative:* Attributing an entire overnight sleep session to the wake-up date (avoids splitting a night across two calendar days, at the cost of differing from Android Health Connect's `aggregateGroupByPeriod` and requiring a nap cutoff heuristic).
- **SwiftUI `.fileExporter` instead of `ShareLink` or direct upload:**
  - *Why:* Gives explicit preview-then-save control with no network permission or implicit share targets; matches Android's `CreateDocument` flow.
  - *Alternative:* Adding `ShareLink` later if users want AirDrop/share-sheet handoff directly to Safari or Files.
- **Disable export when `days[]` is empty:**
  - *Why:* `src/lib/health-import.ts` enforces `days.min(1)`. Preventing an invalid export on-device avoids confusing upload failures in the web app.
- **Keep preview on foreground return (do not wipe on `scenePhase`):**
  - *Why:* On iOS, `.fileExporter` transitions `scenePhase` on some versions, and Apple never reports read-permission revocations anyway. The UI shows a `"Read HH:mm"` timestamp plus explicit **Refresh last 7 days** and **Clear preview** buttons.

### Known limits

1. **Not compiled or tested in this workspace:** Because this repository was edited on Windows without macOS, Xcode, Swift, or XcodeGen, generation, compilation, HealthKit runtime queries, and `XCTest` execution have **not** been run here.
2. **Overnight sleep splits across midnight:** Matches `companion/android` rather than attributing the entire night to wake-up date.
3. **Apple Health read-permission opacity:** Missing data and denied read permissions produce identical empty results; the app cannot display per-category granted badges like Android Health Connect does.
4. **Device lock blocks reads:** Reading while the iPhone is locked returns `HKError.errorDatabaseInaccessible`; the app prompts the user to unlock and retry.
5. **No app icon binary committed:** Add a 1024×1024 PNG before archiving for distribution.
6. **Plain-text export file:** After the user saves the JSON file in Files/iCloud Drive, it is plain text at that destination until deleted.
7. **Non-positive / truncated-to-zero values omitted:** `0`, sub-minute sleep durations, and `< 0.5` kcal totals are omitted rather than emitted as `0` so empty buckets never produce invented zeros. Out-of-bounds totals (`steps > 250000`, `sleepMinutes > 1440`, `activeKcal > 30000`) are omitted with a warning.
