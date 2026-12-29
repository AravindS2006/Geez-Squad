# Daily coaching

The existing Next.js workspace handles role navigation at `/app`. Active studio permissions from Better Auth and Prisma control access. The coaching overview for trainers and admins loads a separate schedule so the general workspace's class and set limits do not truncate the day.

- `/app?view=coaching` shows hosted live appointments, open tasks due through today and plan coverage for active linked clients. For admins the client set spans their studio. The counts exclude walk-ins without a connected account. Their logbook stays available under Coach logbook.
- `/app?view=calendar` navigates hosted appointments by studio day, Monday-based week and calendar month. Sessions use IST. The existing live session editor handles scheduling. A scheduled session past its end is unstarted, which cannot establish a member's attendance.
- `/app?view=follow-ups` filters private notes and open or completed tasks. Open a client's profile to scope the view. Only the author can read or change these records while authorized to coach that active client. A replacement coach cannot inherit private notes.

## Data and API

The additive `20261229090000_coach_records` migration creates CoachRecord in SQLite and PostgreSQL with member and author foreign keys. Studio membership determines tenancy. Existing profile and assignment notes retain their original visibility. Apply the migration before serving the new client. An application rollback can leave the table in place.

Authenticated GET requests to `/api/coach-day?date=YYYY-MM-DD&days=1` accept up to 31 days. Private responses contain the studio date, eligible clients, hosted sessions and the author's records. Only opted-in journals contribute to meal planning status. No food diary details are returned.

POST accepts JSON with action `task` or `note`, userId, title and notes. Tasks also require dueOn (ISO date) and priority (normal or high). Use `complete` with id and boolean done to close or reopen a task. Use `delete` with id to remove a record. Mutations check current access within a serializable transaction and record an audit event without the text.

## Verification

Use Node 22.22, install dependencies with `npm ci`, and follow the existing local environment instructions. No new runtime secret is required. Run `node scripts/local-coaching-check.mjs build` and then `node scripts/local-coaching-check.mjs serve`. In a second terminal run the same runner with `roles`, `unit` and `e2e studio-roles.spec.ts`. Set optional GEEZ_CHROMIUM_PATH to a local Chromium executable on Linux. The default browser remains Edge. These runners use the isolated SQLite test database. Never point test fixtures at a shared deployment.

## Training tools

The trainer can open the exercise library directly at `/app?view=exercise-library`. It shares the plan editor's movement registry and custom exercises. Search matches exercise names and the matched muscle metadata listed in the credits. Filters cover group and equipment. Studio exercises still use the existing authorized creation endpoint.

Editing a plan supports optional instructions per exercise, perceived exertion targets on a 1–10 scale, and changing the exercise order. Saving a copy creates a new plan with fresh block identifiers and preserves the original. Existing blocks remain valid. An exertion target describes the prescription, never measured performance. Existing live class snapshots continue to capture the plan at session start.

The food library at `/app?view=food-library` is available to trainers, administrators and members. It reads the same serving estimates as the coaching journal. Serving adjustments affect only the calculator. Journal entries require an explicit save in Nutrition.

The workspace appearance toggle stores the choice in this browser. Light is the default. Practice and live rooms keep their camera-specific appearance. No theme preference is sent to the server.
