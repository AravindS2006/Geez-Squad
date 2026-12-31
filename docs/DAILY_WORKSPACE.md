# Geez Squad daily workspace implementation plan

Design inputs are the nine-page and eleven-page December exports, the client plan and the current uncommitted public split. Sample clients, targets and mockup counts are illustrations. Start with the trainer's day, keep the member's actions distinct and preserve the owner’s operations home.

## Delivery order and acceptance

1. Capture the existing phone, desktop and landscape layout. Replace three disappearing header patterns with one accessible mobile route chooser across home, quests, explore, coaches and scan. Preserve trial, login, theme and legacy anchors. A visitor should find any public tool without scrolling to the footer.
2. Make the landing page lead to both a trial and a low-friction challenge. Build on monthly quests, scoring and trial intake. Let a visitor understand the rules, participate, return, invite someone without exposing their details and request coaching. Distinguish a request from a confirmed appointment. Count acquisition without publishing contact data, health results or fabricated scarcity.
3. Compose Home from authorized records. Coaches see today's roster, upcoming sessions, preparation gaps and follow-ups linked to plans, measurements, notes and communication. Members see the next session, personal progress, check-in, training and nutrition. Keep missing metrics unknown. Retain admin operations, existing deep links, live rooms, private cues and manual controls.
4. Unify time presentation across physical StudioClass / StudioBooking and online ClassSession / Enrollment. Offer a week selector, session actions, calendar export with stable IDs and collision checks including edits. Preserve queue ordering and reminder deduplication. Follow with recurring series and exceptions, staff availability and leave, revocable feeds and provider-specific two-way updates with cancellation and conflict handling.
5. Extend WorkoutPlan blocks, exercise library and PlanAssignment with dated versions. Freeze prescriptions before execution. Keep set logs, corrections, feedback and substitutions distinct. Support split, difficulty, rest, load, supersets, circuits and media. Compare planned and completed work against the previous session without treating absence of a log as a missed session.
6. Separate meal prescriptions from NutritionEntry. Provide reusable timed meals, portions, regional foods, swaps and water, with explicit member confirmation. Keep private journal access and clinical restrictions. Add coach tasks with due dates, priorities, completion and history, respecting current assignment on each read and write. Use new domain tables with paired SQLite and PostgreSQL migrations, never a dashboard table.
7. Connect phone data through scoped import, source IDs, units, timestamps, deduplication, consent, withdrawal, deletion and export. Keep imported data private until separately shared. Verify Health Connect on Android and HealthKit on iOS before claiming device sync. Test denied permissions, overlapping sources and offline retries.
8. Build daily and weekly reviews from attendance, sets, assessments, goals and reported meals. Show evidence for alerts and leave draft plans subject to coach review. Use existing messages and email before authorized WhatsApp Business delivery. Add opt-outs, notification history and retention reporting. No automatic clinical advice.

## Verification

Run typecheck, lint, format check, isolated unit, affected API, role, Playwright and accessibility suites and the context index check. Exercise cross-studio denial, reassignment, duplicate submissions, date boundaries and empty accounts. Inspect 390×844, 844×390 and 1440×900. Verify real phone permissions, PostgreSQL and external provider delivery separately.

## Decision log

- Keep the studio’s ink and lime palette over the reference's blue admin template or a new gradient theme. This keeps public and signed-in screens recognizable.
- Put a single next action above secondary metrics instead of a full grid or a blank launcher. This prioritizes small phones.
- Treat unknowns as missing rather than zero or failure. Keep coaching judgments separate from recorded events.
- Use a labeled Menu and native dialog over a crowded phone link strip or a hidden icon-only drawer. Keep the login visible. Keep desktop links inline and give Explore its own section shortcuts.
- Offer an anonymous, device-local quest tracker before requesting contact details. Considered mandatory signup and a public leaderboard. Private progress lowers entry friction and avoids public health disclosures. Invitations carry a challenge link instead of personal results.
- Keep the calendar in Live sessions with week navigation and portable iCalendar downloads. Considered a month wall on Home and a separate calendar app. A week leaves room for actions and does not change the studio booking source of truth.
- Archive a prescription on assignment instead of copying every draft or linking only to the mutable template. History starts with new assignments.
- Record the member’s confirmation against the exact planned meal. Considered inferring adherence from diary calories or auto-completing a plan. Both risk claiming completion without evidence.
- Show phone totals on the member dashboard and inside the coach’s client detail. Considered a roster-wide health table and combining self-reports with sensor totals. Keeping sources separate reduces exposure and double counting.
- Use explicit, previewed file transfers from Health Connect rather than continuous background upload or a server-held device token. Replacements are private again. Access is bound to the named coach and the assignment date, not just the account.
- Use a check-in with a reversible daily score rather than streak penalties. Keep coaching requests visibly pending instead of presenting them as reserved appointments.
- Put open follow-ups, suggested actions and history in separate tabs instead of a kanban board. Keep a coach's own tasks separate from the wider admin roster. Suggestions require review before they become tasks.
- Use tentative, non-blocking calendar events for a waitlist or a class still available to book. Treating those exports as confirmed bookings would overstate a commitment.
- Use four configurable meal times in the existing week editor rather than hard-coding the five example meals. Keep the regional food library and member feedback separate from general coaching guidance.

- Use a portrait and a restrained gold accent on the public home page. A looping workout reel would compete with the trial action and use more mobile data. Keep the existing studio tokens inside the workspace.
- Offer an anonymous referral marker instead of a persistent identifier per friend. The studio can measure the channel without building a social graph.
- Use a week of labeled activity bars, a measurement-source breakdown and period comparisons. A single combined performance score would hide the difference between recorded sets, check-ins and estimates.
- Make frequent meals easy to repeat and label food estimates. A fixed calorie target for every member would misrepresent individual plans.
- Keep calendar changes under studio control. Show provider conflicts for review instead of silently overwriting a booking from a personal calendar.
- Offer local draft follow-ups first. External drafting requires an explicit action and excludes identity and contact fields. Automatic sends would bypass coach review.
- Use verified opt-in for WhatsApp session reminders. A phone number from a trial request is insufficient consent for messaging.
- Publish a signed, versioned APK with a checksum on trusted Android changes. A direct debug download would lack release signing continuity. A store listing would need separate approval.
- Provide an offline HealthKit export for iOS developers and testers. A hosted iPhone download requires Apple signing and distribution.

- Give each interactive activity bar at least 44 pixels of width and open on the most recent dates. A squeezed full-month plot left some targets just seven pixels wide. Keep the complete data table available to screen readers.

## Implementation handoff

| Area | Implemented in this checkout | Remaining work |
| --- | --- | --- |
| Public access | Shared navigation, direct tools, challenge and trial routes, section shortcuts | Check physical iPhone and Android browsers with increased text size |
| Acquisition | Anonymous local quest log, daily score, invite link, coached intake, expiry and retry handling | Account sync and anonymous referral attribution are included. Individual referrer tracking is excluded |
| Coach day | Session and preparation queues, roster filters and client actions, assigned-client tasks and history | Team task delegation, end-of-day digest and task notifications |
| Member day | Session and plan actions, seven-day activity, nutrition and check-in cards, phone imports | Configurable goals and longitudinal device comparisons |
| Scheduling | Weekly studio and online agenda, calendar downloads and live host overlap validation | Weekly recurrence, individual edits, leave checks, revocable feeds and Google and Outlook sync are included. Test live providers before rollout. External calendar edits cannot change studio bookings |
| Training | PlanVersion freezes assignment blocks, date and author. Existing session snapshots, logs, exercise library and corrections remain | No retroactive reconstruction of changed templates. Multi-day prescription editing, progression rules and richer exercise media need separate work |
| Nutrition | Timed weekly plans, reuse, explicit meal confirmation and reported adherence | No clinical prescribing, automated medical diets or reminder delivery |
| Connected fitness | Android and iOS companion sources, optional automatic sync and manual JSON import, preview, replacement, scoped sharing, revocation, deletion and account export | Test both native apps on devices. Verify OS background delivery, revoked permissions and offline retries. Direct wearable connections are excluded |
| Communication and AI | Existing messaging, weekly reporting and camera-based coaching remain. Follow-up suggestions use deterministic checks | Optional external drafting and verified WhatsApp reminders require provider setup. No automatic campaigns |

### Test and release notes

See [Android builds, signing and distribution](../companion/android/README.md), [iPhone Shortcuts sync](IPHONE_SHORTCUTS_SYNC.md), [iOS setup](../companion/ios/README.md), [calendar integrations](CALENDAR_SYNC.md), [coach review](COACH_REVIEW.md) and [WhatsApp setup](WHATSAPP_REMINDERS.md). The public /companion route checks GitHub releases for a published android-v tag and an uploaded Geez-Squad.apk. Until one exists it offers the release list. Keep signing key backups outside Git.

Use the isolated runner's health action to exercise task creation, completion and reopening, plan history after a template edit, nutrition permissions, overlapping sessions, reimports, revoked sharing, reassignment and deletion. The phone-activity Playwright spec exercises the browser handoff with a synthetic file. Keep the local test origin on port 3000 for tests that send explicit Origin headers. Run acquisition tests serially because their fixtures temporarily become the default public studio.

Deploy the paired daily_work and health_sync migrations before using these routes. Do not run the SQLite fixtures against a hosted database. Test PostgreSQL and review consent wording and mobile distribution separately. The Android export is a plaintext document at the chosen location. Deleting the server import does not remove that document.
