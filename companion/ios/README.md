# Geez Squad iOS Apple Health Companion

Minimal iOS (SwiftUI + HealthKit) companion app that reads aggregated Apple Health metrics for the last 7 local calendar days (including today), previews both the 7-day table and raw JSON on screen, lets the user save a JSON file via Apple's system document exporter (`.fileExporter`), and offers **opt-in** automatic daily totals sync to a paired Geez Squad HTTPS endpoint.

> **Workspace note:** This repo was edited on Windows without macOS, Xcode, Swift, or XcodeGen installed, so **this project has not been generated, compiled, signed, or tested here**. Follow [Build and check steps](#build-and-check-steps) on a Mac with Xcode 16+ and XcodeGen.

## Privacy and security model

- **Manual export stays offline by default:** Zero analytics, zero crash-reporting SDKs, zero advertising SDKs, and `NSPrivacyTracking = false`. Until the user explicitly consents and pairs an endpoint, no health samples are read on launch/resume and zero network requests are made.
- **Strictly read-only HealthKit scopes:** Requests read access (`toShare: []`) for only three categories:
  - `HKQuantityType(.stepCount)` (steps)
  - `HKCategoryType(.sleepAnalysis)` (asleep stages only; excludes `inBed` and `awake`)
  - `HKQuantityType(.activeEnergyBurned)` (active kilocalories)
- **Opt-in automatic daily totals sync (off by default):**
  - Requires pasting a single pairing string from Geez Squad formatted as `https://host/api/health-sync#CODE` (hidden in a `SecureField` and cleared immediately after pairing) and toggling explicit consent.
  - **Strict endpoint validation:** Splits strictly at `#`, requires `https://`, rejects credentials, query strings, extra fragments, percent-encoded or non-exact paths (must equal `/api/health-sync`), and validates bearer header characters.
  - **No redirects & ephemeral networking:** Uses `URLSessionConfiguration.ephemeral` (no disk cache, no cookies, no credential storage) with a `URLSessionTaskDelegate` that rejects every HTTP redirect (`completionHandler(nil)`).
  - **Two-step protocol:**
    1. `POST` exact endpoint with `Authorization: Bearer CODE`, `Content-Type: application/json`, body `{"action":"pair"}` → HTTP `200` returning `{"token":"..."}`.
    2. Separate `POST` to the same exact endpoint with `Authorization: Bearer token`, `Content-Type: application/json`, body containing the raw existing `healthFile` JSON (`version`, `source`, `days`). HTTP `200` records sync timestamp; HTTP `401` immediately deletes the stored token from Keychain, disables automatic sync, and stops background observers.
  - **Triggers:** Open/resume (`scenePhase == .active`, throttled) and HealthKit background delivery (`HKObserverQuery` + `enableBackgroundDelivery(..., frequency: .hourly)`) where supported on device.
  - **Keychain-only credentials & disable control:** Stores `{ endpoint, token, isEnabled, lastSyncedAt }` in device-only iOS Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`). **Disable & remove token** deletes the Keychain item and stops HealthKit background delivery immediately.
  - **No secret or health logging:** Never logs health values, JSON bodies, pairing codes, tokens, or endpoint URLs, and never writes to `UserDefaults`.
- **Minimal entitlements & plist keys:**
  - `App/GeezSquadHealthExport.entitlements` enables only `com.apple.developer.healthkit` and `com.apple.developer.healthkit.background-delivery` (no clinical records, App Groups, iCloud, or push notifications).
  - `Config/Info.plist` includes an honest `NSHealthShareUsageDescription` covering both manual export and opt-in sync, and intentionally omits `NSHealthUpdateUsageDescription`, `NSHealthClinicalHealthRecordsShareUsageDescription`, `UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace`, and `NSAppTransportSecurity` exceptions.
- **Privacy manifest (`App/PrivacyInfo.xcprivacy`):** Declares `NSPrivacyTracking = false`, empty `NSPrivacyTrackingDomains`, empty `NSPrivacyAccessedAPITypes` (no `UserDefaults`), and declares `NSPrivacyCollectedDataTypeFitness` and `NSPrivacyCollectedDataTypeHealth` (`Linked = true`, `Tracking = false`, `Purpose = AppFunctionality`) to reflect opt-in automatic sync.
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
│   ├── GeezSquadHealthExport.entitlements     # healthkit + healthkit.background-delivery only
│   ├── PrivacyInfo.xcprivacy                  # Zero tracking, zero required-reason APIs, Fitness/Health sync disclosure
│   ├── GeezSquadHealthExportApp.swift         # @main SwiftUI App + AppDelegate background observer hook
│   ├── Export/
│   │   ├── HealthExportContract.swift         # Pure Foundation contract, windowing, sleep merging, validation, JSON encoder
│   │   └── HealthExportDocument.swift         # FileDocument conformance (UTType.json) for .fileExporter
│   ├── Health/
│   │   └── HealthKitDataReader.swift          # Read-only HKHealthStore actor + opt-in HKObserverQuery background delivery
│   ├── Sync/
│   │   ├── HealthSyncConfig.swift             # Pairing URL#CODE parser, HTTPS/path validator, Keychain state model
│   │   ├── HealthSyncKeychainStore.swift      # Device-only Keychain store (AfterFirstUnlockThisDeviceOnly)
│   │   └── HealthSyncClient.swift             # Ephemeral HTTPS-only no-redirect URLSession client (pair + upload)
│   ├── ViewModel/
│   │   └── HealthExportViewModel.swift        # @MainActor state machine (manual export + opt-in auto-sync)
│   └── UI/
│       ├── ContentView.swift                  # Banner, HealthKit actions, opt-in auto-sync card, preview, .fileExporter
│       ├── PrivacyInfoView.swift              # In-app privacy & HealthKit scope disclosure sheet
│       └── Assets.xcassets/
│           ├── Contents.json
│           ├── AccentColor.colorset/Contents.json  # Emerald #047857 light / #34D399 dark
│           └── AppIcon.appiconset/Contents.json    # Single-size 1024×1024 slot (add PNG before release)
└── Tests/
    ├── HealthExportContractTests.swift        # XCTest unit tests for windowing, DST, sleep merge, bounds, JSON contract
    └── HealthSyncConfigTests.swift            # XCTest unit tests for URL#CODE parsing, token extraction, request builder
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
   - Confirm **HealthKit** and **Background Delivery** are enabled and **Clinical Health Records** remains unchecked.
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
   - To verify **opt-in automatic daily sync**:
     - Confirm it defaults to **Off**, and cold launch / resume sends zero network requests.
     - Paste an `http://` link, wrong path, or link missing `#CODE`, and confirm **Pair & enable automatic sync** rejects it locally.
     - Paste a valid `https://host/api/health-sync#CODE`, leave consent off, confirm the button stays disabled; toggle consent on and tap **Pair & enable automatic sync**.
     - Verify the server receives `POST /api/health-sync` with `Authorization: Bearer CODE` and `{"action":"pair"}`, then a separate `POST /api/health-sync` with `Authorization: Bearer <token>` and the raw `healthFile` JSON (`version`, `source`, `days`).
     - Confirm the pasted pairing string is cleared from the field and redirects (`301`/`302`/`307`/`308`) are blocked.
     - Confirm resuming the app triggers a throttled sync and HealthKit background delivery triggers when iOS wakes the app (unlocked device).
     - Return HTTP `401` on upload and verify the saved token is deleted from Keychain and sync switches back to **Off**.
     - Re-pair and tap **Disable & remove token**; verify Keychain entry is removed and background delivery stops.

## App Store & TestFlight distribution notes

- **HealthKit & App Review:** Guideline 5.1.3 requires clear, honest usage strings, minimal scopes, a hosted privacy policy matching `PrivacyInfoView`, and zero unauthorized sharing or advertising use.
- **App Privacy nutrition label:** Because optional automatic sync can transmit aggregated Health & Fitness totals (steps, sleep duration, active energy) to the paired HTTPS endpoint, review Apple's Health & Fitness data-collection disclosures (matching `App/PrivacyInfo.xcprivacy`) and your hosted privacy policy before submission.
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
8. **HealthKit background delivery is best-effort:** iOS throttles `.hourly` background deliveries and blocks HealthKit reads while the device is locked (`errorDatabaseInaccessible`); foreground open/resume sync and manual **Sync now** cover missed windows.
