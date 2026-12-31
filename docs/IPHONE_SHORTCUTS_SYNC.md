# iPhone Sync via Apple Shortcuts (No Apple Developer Account)

This option lets iPhone members sync daily **Apple Health** totals into Geez Squad today without installing a native app, TestFlight build, or Apple Developer account. The native iOS HealthKit companion in [`companion/ios/`](../companion/ios/README.md) remains available for later signing and distribution, and Android Health Connect continues to use the companion APK unchanged.

## Security and privacy model

- **Dedicated upload-only credential:** Generated explicitly inside **Dashboard → Phone activity → Manage activity** via `POST /api/health-days` (`{ "action": "shortcut" }`). A browser cannot call `/api/health-sync` with `{ "action": "pair" }` because `/api/health-sync` rejects requests carrying `Origin` or `Cookie` headers.
- **No secrets in URLs:** Copy the endpoint (`https://<your-studio>/api/health-sync`) and the `Authorization: Bearer <token>` header separately. Never append a token to a URL query string or fragment.
- **Upload-only scope:** Stored on the server only as a SHA-256 digest with `pairedAt` set. Calling `/api/health-sync` with `{ "action": "pair" }` or with `Origin`/`Cookie` headers returns `401`. The credential cannot read account data, workout logs, or coach notes.
- **90-day expiry & instant revocation:** Each credential expires 90 days after creation (the expiry date is displayed in **Phone activity**). Creating a new Shortcut key or pairing another phone replaces and revokes the previous connection. Clicking **Disconnect phone** (or **Delete all imports**) revokes access immediately.
- **Private by default:** Uploaded days start private. Only explicitly shared records are visible to the currently assigned coach; changed totals clear any previous sharing grant for that day.

## Setup steps on iPhone

1. Sign in to Geez Squad and open **Dashboard → Phone activity → Manage activity**.
2. Click **Create iPhone Shortcut key** (or **Replace with Shortcut key** if a connection already exists).
3. Copy the **Endpoint URL** (`https://<your-studio>/api/health-sync`) and the **Authorization header** (`Bearer <token>`) — the key is displayed once and never saved in browser storage.
4. Open the Apple **Shortcuts** app and create a new shortcut:
   - Read daily totals from **Health** for the target date (`Steps`, asleep `Sleep` minutes, and `Active Energy`). Omit any metric that has no recorded data instead of sending `0`.
   - Add **Get Contents of URL**:
     - **URL:** paste the copied Endpoint URL (no key in the URL).
     - **Method:** `POST`
     - **Headers:**
       - `Authorization`: paste the copied `Bearer <token>` header
       - `Content-Type`: `application/json`
     - **Request Body:** `JSON` matching the `HealthFile` contract below.
     - Keep cookies disabled / do not send browser cookies.
5. Open **Automation** in Shortcuts → **+** → **Time of Day** (for example, 9:00 PM daily) → choose **Run Immediately** → select your shortcut.

## Payload contract (`HealthFile` v1)

Matches [`src/lib/health-import.ts`](../src/lib/health-import.ts):

```json
{
  "version": 1,
  "source": "Apple Health",
  "days": [
    {
      "date": "2026-12-31",
      "steps": 6500,
      "sleepMinutes": 420,
      "activeKcal": 280
    }
  ]
}
```

- `version`: literal integer `1`.
- `source`: `"Apple Health"`.
- `days`: 1 to 31 unique `YYYY-MM-DD` dates (dates more than 14 hours ahead of server time are rejected).
- Optional integer metrics per day (at least one required):
  - `steps`: `0`–`250000`
  - `sleepMinutes`: `0`–`1440`
  - `activeKcal`: `0`–`30000`
- Extra fields (such as `userId` or email) are rejected (`400`). Request body must be JSON and under 16 KB.

## Manual entry fallback

If you skip Apple Shortcuts (or a day misses its automation), open **Dashboard → Phone activity → Manage activity → Enter a day manually**:

- Choose the date and source (`Apple Health` or `Health Connect`).
- Enter any combination of steps, sleep hours/minutes, and active kcal. Leave blank metrics empty rather than typing `0`.
- Click **Save day privately**. It validates against the same `HealthFile` contract and replaces only the matching date from that source.

You can also import a saved `.json` file matching the schema above using **Import a JSON file manually**.

## Troubleshooting

- **`401 Pair your phone again.`:** Key expired after 90 days, was replaced/disconnected, or `Origin`/`Cookie` headers were included. Generate a new key in **Phone activity** and update the `Authorization` header.
- **`400` / validation error:** Confirm `version` is `1`, `source` is `"Apple Health"`, `date` is `YYYY-MM-DD`, numbers are whole integers without commas or decimals, and no extra fields are included.
- **No data synced:** Check that the Personal Automation is set to **Run Immediately** and that Shortcuts has read permission in **iPhone Settings → Health → Data Access & Devices → Shortcuts**.
