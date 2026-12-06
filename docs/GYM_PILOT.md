# Gym pilot: first testing at the Geez Squad studio

A checklist for putting the website in front of real members at the Saligramam studio. It
does not replace the release gates in `DEPLOYMENT.md` and `VERIFICATION.md`. It lists what
to set up, what to watch, and what to write down so the pilot produces usable evidence.

## 1. Deploy (owner, about 1 hour)

1. Follow `DEPLOYMENT.md` sections 1 to 5: Neon PostgreSQL, LiveKit Cloud, SMTP email, the
   Vercel project and the production environment table.
2. Run `npm run production:check` with the production values loaded (it never prints them).
   It must pass before `build:vercel` will.
3. Apply migrations with the release workflow (`.github/workflows/release-migrate.yml`),
   stage the deployment, then open on the staged URL:
   - `/` (landing), `/scan` (body scan), `/coaches`, `/login`
   - `/api/health` returns `{"status":"ok"}`
   - a camera page loads the pose model (DevTools → Network: `/pose-assets/…` 200)
4. Promote, then set the `UPTIME_URL` repository variable so the uptime workflow watches it.

## 2. Body scan station

The body scan (`/scan`) needs no account and runs entirely on the device. It is the quickest
thing for walk-in visitors and new trainees to try.

| Item | Setup |
| --- | --- |
| Device | A laptop or tablet on a stand at waist height, 2 to 3 m from a clear patch of floor. A phone in landscape also works. Chrome or Edge is best. Safari on iPhone uses the in-page pose fallback and has not yet been tried on a real device, so test it first. |
| Light | Even light in front of the person. No window or bright light behind them. |
| Floor | About 2 × 2 m clear, a wall within reach for the balance tests, a mat for the plank. |
| Clothes | Fitted gym wear. Loose kurtas or sarees hide the hips and knees and give "not clear" results. |
| Sound | Turn the volume up. A recorded coach voice reads every instruction, the 3-2-1, reps and results aloud, so the person can follow it from 2–3 m away (the speaker button on the camera view mutes it). The screen is kept awake during the scan where the browser allows it. |
| Browser | Allow the camera once for the studio domain. Turn off battery saver: it slows the pose model. |
| After each person | Tap **Scan again** or close the tab. Results stay only in that browser's storage; use a guest/incognito window if members share the device and should not see each other's last score. |

Flow for staff: open `/scan`, optionally type height and weight, tap **Start the scan**, and
let the on-screen guide lead. Each test can be redone or skipped. At the end the member can
send the text summary to the studio WhatsApp, save it as PDF, or book a free review.

## 3. What to record during the pilot

Keep one shared sheet per day. No names are needed for the scan; use initials and consent.

- Device, browser and light conditions for each scan.
- Tests marked "not clear enough" or that would not start (framing hint stuck).
- Coach's own read of the same movement next to the app's score (agree / app too harsh /
  app too kind). This is the first real accuracy evidence; synthetic tests are not.
- Time to finish the full scan, and where people got confused.
- For live sessions: join time, dropped calls, and whether rep counts matched the coach.

## 4. Known limits to tell members

- Scores are coaching estimates from one camera, not a medical or physiotherapy assessment.
- Accuracy has only been checked on synthetic poses and a public test image, not yet on
  members' bodies. The pilot sheet above is how that changes.
- One person in view at a time. Mirrors and people walking behind confuse the tracker.
- Scan results are not saved to member accounts yet; only the WhatsApp summary reaches the
  studio.

## 5. Stop conditions

Pause the pilot and open an issue if any of these happen: the camera light stays on after
leaving `/scan`, a page shows another member's data, `/api/health` reports `unavailable`
for more than a few minutes, or a member reports pain during a test.
