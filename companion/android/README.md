# Geez Squad Android Health Connect Companion

Android (Kotlin + Jetpack Compose) companion app that reads aggregated Health Connect metrics for the last 7 local calendar days (including today), previews them on screen, lets the user manually save a JSON file via Android's Storage Access Framework document picker (`CreateDocument`), and offers **opt-in** automatic HTTPS daily-totals sync on open/resume (plus periodic background sync where supported by Health Connect).

> **Workspace note:** No Android SDK or Gradle toolchain is installed in this local environment, so **this project has not been compiled, linted, or unit-tested locally**, and no binary Gradle wrapper JAR (`gradle-wrapper.jar`) or launcher scripts (`gradlew` / `gradlew.bat`) are committed. Automated verification and signed releases run in GitHub Actions ([`.github/workflows/android-companion.yml`](../../.github/workflows/android-companion.yml)) using Gradle 8.11.1. **Note:** that workflow currently fails if `android.permission.INTERNET` appears in the merged manifest and must be updated outside `companion/android` to match opt-in HTTPS sync. See [CI/CD and signed releases](#cicd-and-signed-releases) and [Build and check steps](#build-and-check-steps) below.

## Privacy and security model

- **Manual-only by default (opt-in sync):** Fresh installs have automatic sync disabled, no endpoint, no stored token, and no background job scheduled. No network requests occur unless the user pastes a pairing link, checks consent, and taps **Connect & enable auto-sync**.
- **Permissions declared:**
  - `android.permission.INTERNET` (used only for explicit opt-in HTTPS pairing and sync; `android:usesCleartextTraffic="false"` blocks plain HTTP).
  - `android.permission.health.READ_STEPS`
  - `android.permission.health.READ_SLEEP`
  - `android.permission.health.READ_ACTIVE_CALORIES_BURNED`
  - `android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND` (optional; requested only when the user taps **Enable background sync** on a device where `HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND` is available).
  - No `WRITE_*`, no `READ_HEALTH_DATA_HISTORY`, and no broad storage permissions. No analytics, crash-reporting, or advertising SDKs.
- **User-triggered permissions and controls:**
  - App launch and `ON_RESUME` never launch a permission prompt. When unpaired or paused, `ON_RESUME` only checks Health Connect availability and already-granted permission status.
  - When paired, consented, and auto-sync is enabled, `ON_RESUME` triggers a daily-totals upload (debounced to 60 seconds). Users can trigger **Sync now**, pause/resume auto-sync, or tap **Disable & disconnect (forget token)** at any time.
  - Manual **Read last 7 days** / **Refresh last 7 days** and **Save JSON file** (`ActivityResultContracts.CreateDocument("application/json")`) are always retained.
- **Pairing & HTTPS sync protocol:**
  - Single pasted pairing string: `https://host/api/health-sync#CODE` (masked input field, cleared immediately after pairing or disconnect).
  - Split at `#`, strictly validate HTTPS scheme, non-blank host, no userinfo/query/fragment/whitespace/path traversal, exact raw path `/api/health-sync` (rejecting encoded or prefixed variants), and visible-ASCII bearer secret (RFC 6750 safe). The validated destination URL (without `#CODE`) is shown before connecting and while paired.
  - **No redirects:** `HttpsURLConnection` runs with `instanceFollowRedirects = false`; any `3xx` response is blocked without forwarding `Authorization`.
  - **Pair:** `POST <exact endpoint>` with `Authorization: Bearer <CODE>`, `Content-Type: application/json; charset=utf-8`, body `{"action":"pair"}`. Expects HTTP `200` with JSON containing string `"token"`.
  - **Sync:** Separate `POST <exact endpoint>` with `Authorization: Bearer <token>`, raw compact `healthFile` JSON (`version`, `source`, `days`). Skips upload when `days` is empty (web importer requires 1..31 days). HTTP `200` succeeds; HTTP `401` immediately **forgets the stored token**, disables auto-sync, and cancels periodic background work.
- **Secure persistence & backups disabled:**
  - Bearer token is encrypted with a non-exportable Android Keystore AES-256-GCM key (`AES/GCM/NoPadding`, random IV per write) and stored in `MODE_PRIVATE` `SharedPreferences`. Unreadable/corrupted ciphertext fails closed (token removed, auto-sync disabled).
  - `android:allowBackup="false"` and `res/xml/data_extraction_rules.xml` exclude root app data from cloud backups and device-to-device transfers.
- **No secrets or health data logged:** Sync, store, reader, and UI code never log pairing links, codes, bearer tokens, response bodies, aggregated values, JSON output, or chosen document URIs.
- **Periodic background sync (where supported):**
  - Uses `WorkManager` (`PeriodicWorkRequest`, ~6-hour interval, `NetworkType.CONNECTED`, exponential backoff capped at 3 retries).
  - Scheduled only when paired, consented, auto-sync enabled, data permission(s) granted, `FEATURE_READ_HEALTH_DATA_IN_BACKGROUND` is available, and `READ_HEALTH_DATA_IN_BACKGROUND` is granted. If unsupported or ungranted, sync runs on app open/resume only.
- **Rationale & system integration:** `PermissionsRationaleActivity` handles both:
  - `androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` (Android 13 and lower)
  - `android.intent.action.VIEW_PERMISSION_USAGE` + `android.intent.category.HEALTH_PERMISSIONS` via `ViewPermissionUsageActivity` alias protected by `android.permission.START_VIEW_PERMISSION_USAGE` (Android 14+)

## JSON export contract

```json
{
  "version": 1,
  "source": "Health Connect",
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
- `source`: string `"Health Connect"`.
- `days`: ascending array of local calendar dates inside `[today - 6 days, today]` (7 calendar days inclusive). Days with no present metrics are omitted (`"days": []` if nothing was recorded in the window).
- `date`: ISO local calendar date `"YYYY-MM-DD"`.
- `steps` (optional integer): `StepsRecord.COUNT_TOTAL`.
- `sleepMinutes` (optional integer): `SleepSessionRecord.SLEEP_DURATION_TOTAL` floored to whole completed minutes (`Duration.toMinutes()`).
- `activeKcal` (optional integer): `ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL` in kilocalories rounded to the nearest whole integer (`roundToLong()`).
- **Never invents zero:** Missing metrics, ungranted metrics, `null` Health Connect bucket values, non-finite/negative values, zero values, and values that truncate/round down to `0` (such as a 45-second sleep record or `0.4` kcal) are omitted from the JSON object. In the on-screen 7-day preview table, absent values are shown as `—`.
- **Web importer validation (`src/lib/health-import.ts`):**
  - Requires `days` to contain **1 to 31** entries with unique dates, so when all 7 days are empty the serializer still produces `"days": []`, while the UI disables **Save JSON file** and explains that at least 1 recorded day is required before importing.
  - Validates upper bounds of `steps <= 250000`, `sleepMinutes <= 1440`, and `activeKcal <= 30000`. The companion does not silently clamp real Health Connect totals.
- Suggested filename: `geez-squad-health-connect-YYYY-MM-DD.json` (using the window end date).

## File map

```text
companion/android/
├── settings.gradle.kts
├── build.gradle.kts
├── gradle.properties
├── .gitignore
├── gradle/
│   ├── libs.versions.toml
│   └── wrapper/gradle-wrapper.properties        # Targets Gradle 8.11.1 (no binary JAR committed)
└── app/
    ├── build.gradle.kts                          # compileSdk 36, minSdk 26, targetSdk 36, JVM 17
    ├── proguard-rules.pro
    └── src/
        ├── main/
        │   ├── AndroidManifest.xml
        │   ├── java/com/geezsquad/healthcompanion/
        │   │   ├── MainActivity.kt
        │   │   ├── PermissionsRationaleActivity.kt
        │   │   ├── export/HealthExportContract.kt
        │   │   ├── health/HealthConnectDataReader.kt
        │   │   ├── health/HealthExportWriter.kt
        │   │   ├── sync/HealthSyncClient.kt
        │   │   ├── sync/HealthSyncContract.kt
        │   │   ├── sync/HealthSyncStore.kt
        │   │   ├── sync/HealthSyncWorker.kt
        │   │   └── ui/
        │   │       ├── MainScreen.kt
        │   │       ├── MainViewModel.kt
        │   │       └── theme/Theme.kt
        │   └── res/
        │       ├── values/strings.xml
        │       ├── values/themes.xml
        │       ├── xml/data_extraction_rules.xml
        │       ├── mipmap-anydpi-v26/ic_launcher.xml
        │       └── drawable/ic_launcher_{background,foreground}.xml
        └── test/java/com/geezsquad/healthcompanion/
            ├── export/HealthExportContractTest.kt
            └── sync/HealthSyncContractTest.kt
```

## Pinned toolchain & versions

| Component | Version | Why |
| --- | --- | --- |
| `androidx.health.connect:connect-client` | `1.1.0` | Latest major stable release (requires `compileSdk = 36`, `minSdk = 26`, AGP `>= 8.9.1`). |
| Android Gradle Plugin | `8.9.1` | Minimum AGP required by `connect-client:1.1.0`. |
| Gradle | `8.11.1` | Default / minimum Gradle version for AGP `8.9.x`. |
| Kotlin + Compose compiler plugin | `2.1.20` | Bundled Compose compiler (no separate compiler version table). |
| JDK | `17` | Required by AGP `8.9.x` and configured in `compileOptions` / `jvmTarget`. |
| Compose BOM | `2025.08.00` | Stable Compose 1.9 family with Material 3. |
| `androidx.core:core-ktx` | `1.16.0` | Stable AndroidX Core extensions. |
| `androidx.activity:activity-compose` | `1.10.1` | Stable `enableEdgeToEdge()` and `ActivityResultContracts.CreateDocument`. |
| `androidx.lifecycle:*` | `2.9.0` | `LifecycleEventEffect`, `collectAsStateWithLifecycle`, `viewModel()`. |
| `androidx.work:work-runtime` | `2.10.4` | Periodic background sync (includes Kotlin coroutines extensions since 2.9.0). |
| `kotlinx-coroutines-android` | `1.10.2` | Explicit Android coroutines dispatcher. |
| `junit:junit` | `4.13.2` | Pure-JVM unit tests for contract, windowing, normalization, and JSON encoding. |

## CI/CD and signed releases

Workflow: [`.github/workflows/android-companion.yml`](../../.github/workflows/android-companion.yml) (JDK 17, Gradle `8.11.1`, Android SDK platform `36`).

### Triggers and trust boundary

| Event | Jobs run | Signing secrets & `contents: write` |
| --- | --- | --- |
| `pull_request` changing `companion/**` or `.github/workflows/android-companion.yml` | `verify` only (`testDebugUnitTest`, `lintDebug`, `assembleDebug`, merged-manifest privacy check) | Never accessed |
| `push` to `master` changing `companion/**` or `.github/workflows/android-companion.yml` | `verify` → `release` | Allowed (trusted `master` only) |
| `workflow_dispatch` on `master` | `verify` → `release` (optional `version_name` input) | Allowed (trusted `master` only) |
| `workflow_dispatch` on any other branch | `verify` only | Never accessed |

### Versioning and release outputs

- **`versionCode`:** set from `github.run_number` via `-PversionCode=<run_number>` (validated in `app/build.gradle.kts` as `1..2100000000`; defaults to `1` for local builds). Do not rename the workflow file without adjusting versioning, because GitHub resets `run_number` per workflow file.
- **`versionName`:** defaults to `0.1.<run_number>`, or the optional `workflow_dispatch` `version_name` input (validated against `^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$`). Local builds default to `0.1.0`.
- **Git tag & GitHub Release:** `android-v<versionName>`, created at the verified `master` commit SHA via `gh release create`. Existing tags fail fast instead of overwriting.
- **Stable release assets:**
  - `Geez-Squad.apk` (signed, verified with `apksigner verify --print-certs`)
  - `Geez-Squad.apk.sha256` (verify locally with `sha256sum -c Geez-Squad.apk.sha256`)
- Both builds check the merged manifest for network permission and disabled cleartext traffic.

### Required repository secrets (trusted `master` release only)

Configure these four GitHub Actions secrets before the first `master` release (never commit keystores, passwords, or `.apk` files):

| Secret | Purpose |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded release keystore (`.jks` / `.p12`), decoded into `$RUNNER_TEMP/android-release/release.keystore` (`chmod 600`) and shredded/removed in `if: always()`. |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password. |
| `ANDROID_KEY_ALIAS` | Signing key alias inside the keystore. |
| `ANDROID_KEY_PASSWORD` | Signing key password. |

To generate a release keystore locally (store it securely outside this repository and back it up — losing it prevents in-place app updates):

```bash
keytool -genkeypair -v -keystore geez-squad-release.jks -alias geez-squad \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 geez-squad-release.jks   # Linux; on macOS use: base64 -i geez-squad-release.jks | tr -d '\n'
```

## Build and check steps

Run these on a machine with **JDK 17**, **Android Studio** (or Android SDK command-line tools with API 36 installed), and **Gradle 8.11.1**:

1. **Generate the Gradle wrapper (first time only):**
   - Option A (CLI): install Gradle 8.11.1 and run inside `companion/android`:
     ```bash
     gradle wrapper --gradle-version 8.11.1
     ```
   - Option B (Android Studio): open `companion/android` directly in Android Studio, allow Gradle sync to download the SDK/dependencies, and optionally generate wrapper scripts from the IDE terminal.

2. **Compile, unit-test, and run Android Lint:**
   - macOS / Linux:
     ```bash
     ./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
     ```
   - Windows PowerShell:
     ```powershell
     .\gradlew.bat :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
     ```

3. **Optional static verification checklist:**
   - Inspect merged manifest (`app/build/intermediates/merged_manifests/debug/processDebugManifest/AndroidManifest.xml`) to confirm `android.permission.INTERNET`, `android:usesCleartextTraffic="false"`, the three `android.permission.health.READ_*` permissions, and optional `android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND` are present with no write/history/storage permissions.
   - Confirm `HealthExportContractTest` (8 tests) and `HealthSyncContractTest` (10 tests) pass.

4. **Manual verification on an Android device or emulator:**
   - **Android 14+ (API 34–36):** Health Connect is built into the OS. Open Health Connect via Android Settings (`Security & privacy > Privacy controls > Health Connect`) or install the official **Health Connect Toolbox** sample app to insert synthetic `StepsRecord`, `SleepSessionRecord`, and `ActiveCaloriesBurnedRecord` entries across the last 7 days (including one day with partial metrics and one empty day).
   - **Android 8–13 (API 26–33):** Install the standalone Health Connect app (`com.google.android.apps.healthdata`) from Google Play.
   - Verify these flows:
     1. Cold launch does **not** trigger a permission prompt or read data.
     2. Tap **Rationale** and also open the app's privacy link from Health Connect settings (verifies both `ACTION_SHOW_PERMISSIONS_RATIONALE` and `VIEW_PERMISSION_USAGE`).
     3. Grant only **Steps**, verify preview shows Steps and `—` for Sleep and Active kcal, and confirm exported JSON omits `sleepMinutes` and `activeKcal`.
     4. Grant all three permissions, tap **Refresh last 7 days**, verify empty days are omitted from JSON and `—` appears in the table.
     5. Tap **Save JSON file**, save to Downloads or Drive via the document picker, overwrite an existing longer file to confirm truncation (`"wt"`), and confirm cancelling the picker shows `"Save cancelled."` without throwing.
     6. Import the saved file into the Geez Squad web dashboard and verify values match.
     7. Revoke one permission in Health Connect settings, return to the app, and confirm the stale preview clears on `ON_RESUME`.
     8. Paste `https://<host>/api/health-sync#CODE`, confirm consent is required before **Connect & enable auto-sync** enables, verify HTTP `3xx` redirects are blocked, verify HTTP `200` pairing clears the input field and persists encrypted token, verify open/resume and **Sync now** POST raw `healthFile` JSON, verify HTTP `401` forgets the token and disables auto-sync, verify **Enable background sync** only appears when `FEATURE_READ_HEALTH_DATA_IN_BACKGROUND` is available, and verify **Disable & disconnect (forget token)** clears token and cancels periodic work.

## Google Play distribution notes

Before distributing publicly on Google Play:

- Complete the Play Console **Health apps** declaration for `READ_STEPS`, `READ_SLEEP`, and `READ_ACTIVE_CALORIES_BURNED`.
- Host a public privacy policy URL that matches `PermissionsRationaleActivity` (and optionally link it inside the rationale screen).
- Configure the four `ANDROID_KEY*` GitHub Actions secrets documented above for CI releases, and decide whether to enable R8 (`isMinifyEnabled = true`) after verifying keep rules for Health Connect protobufs/reflection if needed.

## Kotlin audit notes

Targeted audit findings fixed in this project:

- **Configurable version & optional validated release signing (`app/build.gradle.kts`):** Added `-PversionCode` / `-PversionName` (with env fallbacks and range validation) and a `release` signing config that activates only when `ANDROID_KEYSTORE_*` environment variables are supplied, failing fast on incomplete configuration without ever falling back to debug signing or logging secret values.
- **SAF truncation fallback for cloud document providers (`HealthExportWriter.kt`):** Google Drive's Document Provider rejects `"wt"` with `FileNotFoundException: Unsupported mode: wt`. The writer tries `"wt"` first and falls back to `"rwt"` on `FileNotFoundException`, `IllegalArgumentException`, or `UnsupportedOperationException`, avoiding untruncated `"w"` (which can leave stale trailing bytes on Android 10+).
- **Separate `statusError` state (`MainViewModel.kt`, `MainScreen.kt`):** Previously, `refreshStatus()` kept a stale permission-inspection error in `errorMessage` even after a later check succeeded. Separating `statusError` lets status errors clear cleanly on recovery without wiping unrelated action errors.
- **Empty export aligned with web importer (`MainViewModel.kt`, `MainScreen.kt`):** Because `src/lib/health-import.ts` enforces `days.min(1)`, **Save JSON file** is now disabled when `payload.days` is empty and the status notice explains why, while keeping the preview table and JSON preview visible.
- **Read/save overlap guard (`MainViewModel.kt`):** `readLast7Days()` now guards against starting while `isSaving` is true.

Confirmed clean on static review (still pending real Gradle/Android verification):

- No `android.permission.INTERNET`, no write/background/history Health Connect permissions, backups disabled, no logging of health values/JSON/URIs.
- `PermissionsRationaleActivity` and `ViewPermissionUsageActivity` alias (with `START_VIEW_PERMISSION_USAGE`) cover both API <= 33 and API 34+.
- `HealthConnectDataReader` re-checks granted permissions inside `readLast7Days()`, requests only granted metrics via `aggregateGroupByPeriod`, and rethrows `CancellationException`.
- `HealthExportContract` matches `src/lib/health-import.ts` strict keys and omits null, non-positive, and truncated-to-zero values.
- `MainActivity`, `MainScreen`, and `PermissionsRationaleActivity` use `enableEdgeToEdge()`, `collectAsStateWithLifecycle()`, `LifecycleEventEffect(ON_RESUME)`, and Material 3 components (48dp default minimum touch targets).

Remaining note:

- `src/lib/health-import.ts` caps `steps <= 250000`, `sleepMinutes <= 1440`, and `activeKcal <= 30000`; the companion exports raw rounded/floored Health Connect aggregates without silently clamping them.

## Choices, alternatives, and limits

### Key choices & alternatives

- **`aggregateGroupByPeriod` with `LocalDateTime` and `Period.ofDays(1)`:**
  - *Why:* Single IPC call, civil-time DST-safe daily buckets, and built-in Health Connect deduplication/app-priority resolution for steps, active energy, and sleep.
  - *Alternative:* Calling `aggregate()` 7 separate times (more IPC, identical midnight semantics) or `readRecords(SleepSessionRecord::class)` with manual interval merging and wake-up-date attribution (avoids splitting overnight sleep across midnight, but requires custom app-priority overlap resolution and more code).
- **Empty days omitted from `days[]`:**
  - *Why:* Keeps the JSON minimal and unambiguous when no metric exists; the on-screen preview still shows all 7 dates with `—`.
  - *Alternative:* Including `{"date":"YYYY-MM-DD"}` skeleton objects for empty days if the web importer ever prefers fixed 7-row arrays.
- **Zero-dependency Kotlin JSON serializer (`HealthExportJsonSerializer`):**
  - *Why:* Exact key ordering, guaranteed bare integer types, RFC 8259 string escaping, no reflection, no extra Gradle plugin (`kotlinx.serialization`) or Android-only `org.json` dependency in pure JVM unit tests.
  - *Alternative:* `kotlinx-serialization-json` (better if the schema grows significantly or needs bidirectional parsing).
- **SAF `CreateDocument("application/json")` (no Share Sheet, no storage permission):**
  - *Why:* User picks the exact local or cloud destination; avoids granting `READ/WRITE_EXTERNAL_STORAGE` or sending health files through an implicit share chooser.
  - *Alternative:* Adding `FileProvider` + `ACTION_SEND` if users request direct sharing to another app, or direct HTTPS upload (explicitly rejected here for offline privacy).
- **Jetpack Compose + Material 3 without `material-icons-*`:**
  - *Why:* Minimal APK and dependency surface; clear text labels work well with TalkBack and avoid BOM icon artifact churn.
- **`minSdk = 26`, `connect-client:1.1.0`:**
  - *Why:* `1.1.0` is stable (avoiding `1.2.0-alpha` churn) and requires `minSdk = 26`, which also supplies native `java.time` without core library desugaring.

### Known limits

1. **Not compiled or tested in this workspace:** Because no Android SDK, JDK, or Gradle installation exists here, Gradle sync, Kotlin compilation, Android Lint, JUnit execution, and device/emulator behavior have **not** been executed and must be verified on an Android dev machine before shipping.
2. **No Gradle wrapper binary committed:** `gradle-wrapper.jar`, `gradlew`, and `gradlew.bat` are intentionally omitted instead of fabricating binaries; run `gradle wrapper --gradle-version 8.11.1` once.
3. **Overnight sleep splits across midnight:** `aggregateGroupByPeriod` with `Period.ofDays(1)` splits an overnight session (e.g., 23:30–07:00) into two calendar days (30 min on day 1, 420 min on day 2) rather than attributing the entire night to wake-up date.
4. **Provider quirks across OEMs:** Third-party writers (e.g., Samsung Health, Fitbit, vendor watches) may write delayed daily rollups or single-day spans; Health Connect's user-configured **App priority** determines how overlapping records deduplicate.
5. **Non-positive / truncated-to-zero values omitted:** `0`, negative, non-finite, sub-minute sleep durations, and `< 0.5` kcal totals are omitted rather than emitted as `0`, which avoids inventing zeros from empty or rounding-artifact buckets.
6. **Background sync depends on Health Connect feature support:** Periodic background reads require `FEATURE_READ_HEALTH_DATA_IN_BACKGROUND` and explicit `READ_HEALTH_DATA_IN_BACKGROUND` user consent. Where unsupported or ungranted, sync runs on app open/resume only. No historical reads older than 30 days are requested.
7. **Health Connect permission dialog limit:** On Android 14+, repeatedly denying permissions stops the system prompt from showing; users must re-enable access via **Open Health Connect settings** (button provided).
8. **Play Store button assumes Google Play (`com.android.vending`):** Devices without Play Store show an inline error if Health Connect requires installation/update.
9. **Local file security after export:** Once saved via the document picker, the JSON file is plaintext in the location the user chose (e.g., Downloads or a cloud drive). Users should delete exported files after importing them if unwanted.

## Official documentation consulted

- [Health Connect: Get started](https://developer.android.com/health-and-fitness/health-connect/get-started)
- [Health Connect: Read aggregated data](https://developer.android.com/health-and-fitness/health-connect/read-aggregated-data)
- [Health Connect Jetpack releases (`connect-client:1.1.0`)](https://developer.android.com/jetpack/androidx/releases/health-connect)
- [Android Gradle plugin 8.9 release notes](https://developer.android.com/build/releases/past-releases/agp-8-9-0-release-notes)
- [Compose BOM to library mapping](https://developer.android.com/jetpack/compose/bom/bom-mapping)
- [Control backup with `dataExtractionRules`](https://developer.android.com/identity/data/autobackup)
- [Compose `LifecycleEventEffect` API](https://developer.android.com/topic/libraries/architecture/lifecycle)
