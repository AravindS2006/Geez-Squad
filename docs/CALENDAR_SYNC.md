# Calendar sync (Google, Outlook, and Apple ICS)

Geez Squad keeps `ClassSession`, `StudioClass`, `Enrollment`, and `StudioBooking` as the single source of truth. External calendar connections are per-user and stored in `CalendarConnection` (`@@unique([userId, provider])`).

**Core invariant:** calendar sync never silently writes back to studio schedules, bookings, or enrollments. Remote edits and optimistic concurrency failures are surfaced as conflicts for the signed-in user to resolve explicitly.

## Supported providers

| Provider | Mechanism | Direction | What is synced |
| --- | --- | --- | --- |
| Google Calendar | OAuth 2.0 Authorization Code + PKCE (`S256`) against Calendar API v3 | App → Google with conflict detection | Committed events (`hosting`, `enrolled`, `booked`) and cancellations |
| Outlook Calendar | OAuth 2.0 Authorization Code + PKCE (`S256`) against Microsoft Graph v1.0 | App → Outlook with conflict detection | Committed events (`hosting`, `enrolled`, `booked`) and cancellations |
| Apple Calendar | Revocable private `.ics` subscription feed (RFC 5545 + RFC 7986) | Read-only subscription pulled by Apple Calendar / iCloud | Committed events and cancellations (no rosters or private notes) |

Waitlisted sessions and unbooked studio catalog classes are intentionally excluded from OAuth sync and Apple subscription feeds so external calendars do not overstate unconfirmed commitments.

## Routes

- `GET /api/calendar/connections` — authenticated status summary for Google, Outlook, and Apple connections (never returns tokens, hashes, or sealed state blobs).
- `POST /api/calendar/oauth/start` — authenticated, origin-checked, rate-limited start for `{ provider: 'google' | 'outlook', timeZone? }`. Sets a short-lived AES-256-GCM encrypted `HttpOnly`, `SameSite=Lax` cookie (`__Host-geez_cal_oauth_<provider>` on HTTPS) and returns `{ authorizeUrl }`.
- `GET /api/calendar/oauth/callback/[provider]` — authenticated path-based OAuth callback (`google` or `outlook`). Verifies cookie authenticity, user ID match, constant-time `state` match, provider match, and expiry; clears the cookie on every path; exchanges the code using PKCE `code_verifier`; encrypts credentials and state.
- `POST /api/calendar/sync` — authenticated manual sync and explicit conflict resolution (`{ provider, timeZone?, conflictKey?, resolution?: 'push_studio' | 'keep_remote' }`).
- `POST /api/calendar/disconnect` — authenticated disconnect for `google`, `outlook`, or `apple`. Best-effort calls Google's RFC 7009 revocation endpoint (`https://oauth2.googleapis.com/revoke`) before deleting the connection row.
- `POST /api/calendar/ics` — authenticated `{ action: 'create' | 'rotate' | 'revoke', timeZone? }`. Returns `feedUrl` and `webcalUrl` once on create/rotate.
- `GET /api/calendar/ics/[token]` — public bearer-token feed endpoint returning `text/calendar; charset=utf-8` with `REFRESH-INTERVAL;VALUE=DURATION:PT1H`, `X-PUBLISHED-TTL:PT1H`, `Cache-Control: private, max-age=300`, and `X-Content-Type-Options: nosniff`. Unknown, malformed, or revoked tokens return identical `404` responses.

## Environment variables

Configure these only in your deployment provider or local untracked `.env` (never commit values):

```text
CALENDAR_TOKEN_KEY=
GOOGLE_CALENDAR_CLIENT_ID=
GOOGLE_CALENDAR_CLIENT_SECRET=
MICROSOFT_CALENDAR_CLIENT_ID=
MICROSOFT_CALENDAR_CLIENT_SECRET=
MICROSOFT_CALENDAR_TENANT_ID=common
```

- `CALENDAR_TOKEN_KEY` (recommended, minimum 32 characters): master secret for HKDF-SHA256 derivation of calendar credential, state, handshake, and ICS-token HMAC keys. If omitted, `BETTER_AUTH_SECRET` is used as a domain-separated fallback. Rotating `CALENDAR_TOKEN_KEY` invalidates previously sealed connections and requires users to reconnect.
- `MICROSOFT_CALENDAR_TENANT_ID`: optional tenant identifier (defaults to `common` for personal Microsoft accounts and work/school accounts).

### Registered redirect URIs

Configure exact path-only redirect URIs (no query strings):

- Google Cloud Console: `<ORIGIN>/api/calendar/oauth/callback/google`
- Microsoft Entra ID: `<ORIGIN>/api/calendar/oauth/callback/outlook`

### Minimal OAuth scopes

- Google: `https://www.googleapis.com/auth/calendar.events openid email`
  - Uses `access_type=offline`, `prompt=consent`, `include_granted_scopes=false`, `code_challenge_method=S256`.
- Microsoft: `offline_access Calendars.ReadWrite`
  - Uses `code_challenge_method=S256` and reads `GET /v1.0/me/calendar?$select=id,name,owner` for the account label (no `User.Read` scope required).

## Encryption and security model

- **Credentials and sync state:** AES-256-GCM versioned envelope (`v1.<iv>.<tag>.<ciphertext>`) with HKDF-SHA256 domain separation (`credentials`, `state`, `oauth-handshake`, `ics-token`). Additional Authenticated Data binds ciphertext to `purpose:userId:provider` so rows cannot be transplanted across users or providers.
- **OAuth handshake state:** sealed inside an `HttpOnly`, `SameSite=Lax` cookie (`__Host-` + `Secure` on HTTPS, 10-minute TTL). Only random opaque `state` bytes are sent in the redirect query string.
- **Apple ICS tokens:** format `<connectionId>.<randomSecret>`. The secret is 32 CSPRNG bytes (`base64url`) and only its keyed HMAC-SHA256 digest is stored inside encrypted `credentials`, compared with `crypto.timingSafeEqual`. Rotating or revoking immediately invalidates the old URL with `404`.
- **Privacy:** synced event bodies and ICS feeds omit participant rosters, emails, phone numbers, private coaching notes, metrics, and nutrition data. Errors persisted to `lastError` are passed through `redactText`.
- **Audit and throttling:** connection start, connect, disconnect, Apple link create/rotate/revoke, and conflict resolutions write `AuditEvent` entries. All routes apply rate limits; `/api/calendar/ics/[token]` checks `localRateLimit` before any database read and applies DB `rateLimit` only after matching an existing row.

## Sync, cancellations, and conflict handling

1. **Create & deduplicate:** missing local mappings query Google (`iCalUID` with `showDeleted=true`) or Microsoft Graph (`singleValueExtendedProperties`) before inserting. Microsoft creates also send a deterministic `transactionId`.
2. **Updates:** unchanged fingerprints are no-ops. Studio updates send `PATCH` with `If-Match` (`etag` on Google, `@odata.etag` / `W/"<changeKey>"` on Outlook).
3. **Cancellations & unenrollment:** future synced events that become cancelled or leave the user's committed set are deleted with `If-Match`. Already-past events are never deleted. `404` and `410` responses mark the local mapping `removed` cleanly.
4. **Remote conflicts:** if a remote event's normalized title/time changed, is cancelled/deleted remotely, or returns `412 Precondition Failed`, sync records a conflict (`remote_modified`, `remote_cancelled`, or `remote_deleted`) without overwriting the remote event or mutating Geez Squad records.
5. **Explicit resolution:** in `WeekAgenda` → **Calendar sync**, users choose either:
   - **Push studio version:** updates or removes the external event using the reviewed remote ETag (`If-Match`). If the remote changed again in between, the conflict stays open with the fresh remote snapshot.
   - **Keep calendar version:** stores the reviewed remote ETag and studio fingerprint so subsequent syncs preserve the external edit until either side changes again.
6. **Token refresh & revocation:** access tokens within 2 minutes of expiry refresh automatically and re-encrypt rotated tokens. `400 invalid_grant` or `401` responses set `needsReconnect: true` cleanly without exposing raw provider error text.

## Limits and non-goals

- Manual / on-demand sync only: background webhooks, push channels, and scheduled cron sync are not implemented yet.
- One-way studio authority: external calendar edits do not mutate studio sessions or bookings.
- Apple / iCloud uses read-only revocable ICS subscriptions rather than CalDAV write access. Refresh timing is controlled by Apple Calendar (`REFRESH-INTERVAL` and `X-PUBLISHED-TTL` are advisory).
- Microsoft Graph has no single universal server-side OAuth token revocation endpoint matching Google's `/revoke`; disconnecting removes local encrypted credentials, and users can revoke app consent directly in their Microsoft account permissions page.
- Recurring series expansion, incremental `syncToken` / `@odata.deltaLink` polling across non-app events, and per-secondary-calendar selection are not implemented in this slice.
- Live OAuth credentials, real Google/Microsoft/Apple clients, PostgreSQL runtime queries, and browser screenshots were not exercised during this task because others are active and external credentials/servers are unavailable.

## Official documentation references

- [Google OAuth 2.0 for Web Server Applications](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Google Calendar API v3 Events Reference](https://developers.google.com/workspace/calendar/api/v3/reference/events)
- [Google Calendar API v3 Incremental Sync](https://developers.google.com/workspace/calendar/api/guides/sync)
- [Microsoft Graph Calendar API — Update Event & If-Match](https://learn.microsoft.com/en-us/graph/api/event-update)
- [Microsoft Graph — Delta Query for Events](https://learn.microsoft.com/en-us/graph/api/event-delta)
- [RFC 5545 (iCalendar)](https://www.rfc-editor.org/rfc/rfc5545)
- [RFC 7986 (New Properties for iCalendar — REFRESH-INTERVAL)](https://www.rfc-editor.org/rfc/rfc7986#section-5.7)
