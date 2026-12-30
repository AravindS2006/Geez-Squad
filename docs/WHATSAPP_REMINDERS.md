# Opt-in verified WhatsApp session reminders

Geez Squad supports optional live-session reminders through the **Meta WhatsApp Business Cloud API** using pre-approved message templates. It is **disabled by default**: no real WhatsApp messages are sent unless the operator explicitly configures Cloud API credentials and enables the feature flags.

## Safety posture & consent model

- **Default disabled:** `WHATSAPP_DELIVERY` defaults to `disabled`, and `WHATSAPP_SESSION_REMINDERS` must also be `on` before any scheduled reminder can be sent.
- **Explicit opt-in + OTP verification:** A user enters their own E.164 WhatsApp number, receives a 6-digit verification code via an approved Meta template, and confirms it. Reminders are only ever queried for users with a `WhatsAppConsent` record whose `verifiedAt` timestamp is non-null.
- **No plaintext OTP storage:** Only a keyed HMAC-SHA256 digest (`codeHash`) bound to `userId + phone + code` and an expiry (`expiresAt`, 10 minutes) are stored. Verification uses `timingSafeEqual`.
- **Idempotent delivery & reschedule handling:** Each sent reminder is claimed in `SessionReminder` under `kind` values `whatsapp:booked`, `whatsapp:day`, and `whatsapp:hour` (separate from email kinds `booked`, `day`, `hour`). The unique key `(enrollmentId, kind, startsAt)` prevents duplicate sends across concurrent cron and scheduling runs while letting rescheduled sessions receive fresh reminders.
- **Eligibility checks:** Same `participation()` check as email reminders and live-room joining (active studio, active member, valid term covering the session day in IST).
- **Opt-out, export, and deletion:** Turning off WhatsApp reminders (`POST { action: "opt_out" }` or `DELETE /api/whatsapp-consent`) deletes the user's `WhatsAppConsent` row immediately. Account export (`/api/export`) includes `reminderConsent` (`phone`, `verifiedAt`). Account deletion cascades `WhatsAppConsent`.
- **Privacy in logs:** Raw phone numbers, OTP codes, access tokens, and Meta error bodies are never logged. Only allow-listed fields (`provider: 'whatsapp_cloud'`, `action`, `status`, `durationMs`, error type/code) are emitted.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `WHATSAPP_DELIVERY` | `disabled` | Set to `cloud` to allow Graph API calls; `disabled` (default) or `test` never calls Meta. |
| `WHATSAPP_SESSION_REMINDERS` | off | Set to `on` (alongside `WHATSAPP_DELIVERY=cloud`) to enable automatic session reminders. |
| `WHATSAPP_ACCESS_TOKEN` | empty | Permanent or system-user Meta Cloud API bearer token (server-only secret, >= 16 chars). |
| `WHATSAPP_PHONE_NUMBER_ID` | empty | Meta WhatsApp Business phone number ID (digits only). |
| `WHATSAPP_API_VERSION` | `v21.0` | Graph API version (`vXX.Y`). |
| `WHATSAPP_CODE_SECRET` | `BETTER_AUTH_SECRET` | Optional dedicated HMAC key (>= 16 chars) for OTP hashes and phone rate-limit fingerprints. |
| `WHATSAPP_TEMPLATE_LANG` | `en` | Approved template language code (e.g. `en`, `en_US`). |
| `WHATSAPP_VERIFY_TEMPLATE` | `geez_verify_code` | Approved verification OTP template name. |
| `WHATSAPP_VERIFY_COPY_BUTTON` | off | Set to `on` only if your verification template includes a copy-code URL button at index `0`. |
| `WHATSAPP_BOOKED_TEMPLATE` | `geez_session_booked` | Approved booking confirmation utility template. |
| `WHATSAPP_DAY_TEMPLATE` | `geez_session_day_reminder` | Approved day-before reminder utility template. |
| `WHATSAPP_HOUR_TEMPLATE` | `geez_session_hour_reminder` | Approved hour-before reminder utility template. |

## Required Meta templates

Create and get Meta approval for these templates before setting `WHATSAPP_DELIVERY=cloud`. All dynamic parameters are sanitized to remove newlines, tabs, and repeated spaces and bounded in length.

1. **`geez_verify_code`** (`AUTHENTICATION` or `UTILITY`)
   - Body: `Your Geez Squad verification code is {{1}}. It expires in 10 minutes.`
   - Parameter `{{1}}`: 6-digit code.
   - Optional: enable `WHATSAPP_VERIFY_COPY_BUTTON=on` if configured with a copy-code button at index `0`.
2. **`geez_session_booked`** (`UTILITY`)
   - Body: `Hi {{1}}, you are booked for {{2}} on {{3}} with {{4}}.`
3. **`geez_session_day_reminder`** (`UTILITY`)
   - Body: `Hi {{1}}, reminder that {{2}} is coming up on {{3}} with {{4}}.`
4. **`geez_session_hour_reminder`** (`UTILITY`)
   - Body: `Hi {{1}}, {{2}} starts soon ({{3}}) with {{4}}.`

For all three session reminder templates, body parameters are sent in this fixed order:

- `{{1}}`: trainee first name (or `there`)
- `{{2}}`: session title
- `{{3}}`: session date & time label in IST (e.g. `Thursday, 3 December · 6:30 pm – 7:15 pm IST`)
- `{{4}}`: studio name (with coach name when assigned)

## Rate limits

All multi-minute and daily limits are stored in the shared `RateLimit` table (SQLite and PostgreSQL):

- Request OTP: **3 per 15 minutes** and **5 per 24 hours** per user.
- Request OTP per phone fingerprint: **5 per 24 hours** per HMAC-hashed phone (prevents spamming a single number across accounts without storing the raw phone in `RateLimit`).
- Verify OTP: **5 attempts per 15 minutes** per user; reaching the limit invalidates the pending `codeHash` and `expiresAt`.
- Automatic session reminders: **6 per 24 hours** per user.
- General API route burst limit: **20 writes/minute** and **60 reads/minute** per user.

## API and UI surface

- `GET /api/whatsapp-consent` — returns `{ available, remindersEnabled, templateLanguage, consent }` for the signed-in user (masked phone only; never returns `codeHash`).
- `POST /api/whatsapp-consent` — discriminated union on `action`:
  - `{ action: "request_code", phone }` — fails closed with `503` when `WHATSAPP_DELIVERY` is disabled; delivers OTP via Meta Cloud API before updating consent so an existing verified number is preserved on delivery failure.
  - `{ action: "verify", code }` — verifies the 6-digit code in constant time and sets `verifiedAt`.
  - `{ action: "opt_out" }` — idempotently deletes the user's `WhatsAppConsent` record.
- `DELETE /api/whatsapp-consent` — same idempotent opt-out with origin check.
- `src/components/whatsapp-preferences.tsx` — exports `WhatsAppPreferences()` for mounting inside account settings.

## Remaining production checks

No real Meta WhatsApp Business API calls are executed in local development or CI. Before enabling in production:

1. Complete Meta Business verification and register the sending phone number.
2. Submit and obtain approval for all four templates in the configured language.
3. Confirm user-facing privacy policy wording covers WhatsApp reminders and opt-out steps.
4. Set secrets in Vercel Production only (never commit tokens) and run a controlled test against a consenting staff number before setting `WHATSAPP_SESSION_REMINDERS=on`.
5. Run PostgreSQL CI migration checks (`prisma/postgres/migrations`) when deploying the `daily_work` migration.
