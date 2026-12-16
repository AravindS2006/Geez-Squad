# Geez Squad product plan

Working brief from answers 1–70 and the confirmed mobility comparison. The delivery queue describes the full target. The implementation notes below identify what is available for local testing.

## Who the product serves

Jeeva Sundaramoorthy’s team runs one studio at No. 6, 80 Feet Road, Sathya Garden, Saligramam, Chennai 600093. Plan for 500+ members and 20+ trainers. In-person coaching uses an internet connection. Members around the world join by video. English, installable web experiences cover public discovery, member, coach, reception, management and super administration.

Lead with mobility and strength for everyday life. Visitors can try fitness tools before paying. Offer individual coaching by default and small groups of up to five online. Include corrective exercise, transformation, general fitness, sport, yoga, Zumba and nutrition. Leave prices configurable. Exclude franchises, third-party gym onboarding, a coach marketplace, corporate wellness, certification sales, retail, lead pipelines, lockers, cycle tracking, member video uploads and member-to-member private messaging.

## Existing product findings

- Email signup, studio membership, role grants and coach assignments exist. A job title does not grant access. The studio floor searches the authorized roster beyond the previous 300-member limit and displays results in batches.
- The coach can record sessions, run LiveKit calls and correct assisted counts. Preserve manual logging, private cues and ordinary calls without recording. Keep one person per camera. The member has a radar and coaches have a total history chart. Both APIs return up to 12 assessments in descending date and creation order.
- The daily journal records energy (1–5), soreness (0–5), sleep hours, workout effort (1–10), weight in kg and notes. Yesterday's optional questions cover morning sunlight duration and time, stress, alcohol count, caffeine servings and last intake time, and hydration. Preserve skipped answers as unknown. See src/components/check-in-journal.tsx and src/lib/daily-check-in.ts.
- The food model parses common local dishes and portions into approximate energy, macros and fibre. The entry schema saves calories, protein, carbohydrate, fat and water. Manual estimates work without photo processing. Access to nutrition stays private by default.
- Fitness tools already include BMI, BMR, energy targets, body fat estimates, waist ratio, hydration, heart rate zones, estimated one-rep max, a mobility self-screen and routines. See src/lib/fitness-tools.ts.
- Active coach assignment controls private text and voice conversations. An administrator role alone does not grant access. Community posting is distinct from direct messages.

## Confirmed feature — compare Geez mobility screens

**Primary user** An assigned coach reviewing a returning member, with the same breakdown on the member's profile. Phone and desktop.

**Done means**

1. Show deep squat, toe touch, shoulder reach, 90/90 hip switch, knee to wall and thoracic rotation. Show the current observation and score out of three. For two valid screens show dates, both scores and signed changes or Same, even when the total is unchanged.
2. Use the two latest valid screens returned by the authorized API. Preserve creation order on the same day. A first screen has no fabricated trend. An empty history has no scores.
3. If the current score is zero, identify painful movements, recommend stopping and seeking professional assessment, and suppress training prompts. Show guidance during coach entry too.
4. Preserve the radar, history chart, access checks, schema, camera and counting behavior. Keep Technogym readings separate. No device integration in this feature.

**Verification** Unit tests for invalid, single, mixed and same-day data. Browser checks at 390 and 1280 pixels. Verify the studio floor API against isolated fixtures. On physical Safari and Android, review a first screen, save a retest as the assigned coach and confirm the same movement changes on the member profile.

## Implementation notes for the pilot

- **Reception** Link an active staff record to a verified account with a matching email in Team. Grant attendance access or include class booking. Check the Reception view using that account. Deactivate the record or revoke the grant to remove access. A reception grant alone exposes no journal, nutrition or payroll data.
- **Memberships** Review the effective date, remaining period and charges before confirming a freeze, transfer, upgrade or early end. Changes start tomorrow or later. Existing receipts and balances stay with the original term. Settle refunds separately. Check future bookings after a change.
- **Scheduling** A member can explicitly join a full class waiting list. The first eligible person moves into an open place when a confirmed booking is cancelled or capacity grows. Check My bookings for the resulting status. Class cancellation releases both lists.
- **Management** Open Staff & equipment to record shifts, attendance, leave, equipment and service history. The owner can record salary and commission and mark entries paid. Paid entries lock. This register does not transfer funds.
- **Coaching** Use the member and coach mobility breakdowns to review a reassessment. Both participants can record, preview, discard and send voice notes up to 30 seconds. Stored WAV audio uses up to roughly 1 MB per note. Establish retention, backup and storage budgets before rollout.
- **Nutrition** Customize four meal slots per day in a repeating week, swap dishes, review groceries and confirm portions in the diary. Twelve local dishes provide starting options. Leave `GEEZ_MEAL_PHOTO_KEY` unset for manual-only logging. Enabling it allows a consented, resized JPEG to be submitted to OpenAI for editable suggestions. Review data processing terms, provider retention and costs before enabling it. The application requests no stored completion. The parser has local tests. Live recognition quality still needs validation.
- **Education** Open Exercises and Learn in Fitness Lab for movement guidance, safety notes and six lessons with knowledge checks.

Apply the matching database migrations and regenerate the Prisma client before running the updated application. Test the PostgreSQL migrations on a restored staging copy before release. Verify denied access after staff revocation and coach reassignment, microphone permissions on mobile, camera calls, install and update behavior, and recovery after a network interruption.

## Delivery queue and acceptance criteria

| Priority | Workflow | Observable outcome |
| --- | --- | --- |
| 1 | Studio access and roster | An owner can locate member 501. An assigned coach sees only authorized members. A receptionist can handle attendance without seeing private health data. Test role changes and direct API requests for all five roles. |
| 2 | Enrollment and reception | Email signup leads to approval and assignment. Trials, referrals, family offers and discounts use configurable rules. Freeze, upgrade, transfer, renew and cancel preserve receipts and term history. Send each expiry reminder once. |
| 3 | Scheduling and attendance | Booking the final place concurrently never overfills a class. Cancellation advances the waitlist in order. Use Chennai time for studio days and show remote appointments in the participant's time zone. Retain manual/code entry if hardware is unavailable. |
| 4 | Coaching | Assess, assign a reusable scheduled plan, log a floor or video session, review weekly adherence and reassess. Record missed work without alerts. Support coach choice, change and reviews. Test one-to-one and five-person calls. |
| 5 | Private conversations | Assigned coach and member can send text and voice both ways. Deny unrelated members and former coaches on read, upload and playback. Request microphone access only on record. Provide preview and discard before sending. |
| 6 | Tamil Nadu nutrition | Support vegetarian and non-vegetarian portions, recipe variations, meal swaps, shopping lists, water, micronutrients and supplement education. Confirm estimates and portions before saving a photo result. Mark unavailable nutrients unknown. Respect sharing choices. |
| 7 | Training library | Filter by muscle, equipment, limitation and training type. Include technique, safety, common mistakes and alternatives. Cover hypertrophy, strength, functional, cardio, HIIT, home, yoga, mobility, endurance and sport. Log tempo, RPE, RIR, supersets, drops, rest and records. Coach reviews progression suggestions. |
| 8 | Fitness education and reports | Offer articles, quizzes and interactive anatomy. Explain formula sources and limits. Add lean mass, aerobic fitness, activity, recovery and trend reports. Export dated reports with units and data sources. Review age and pregnancy suitability before personalized advice. |
| 9 | Studio operations | Track equipment maintenance, staff shifts, attendance, leave, salaries and commissions. Restrict payroll visibility. Reconcile edits against an audit trail. |
| 10 | PWA and release | Test install, update, safe areas, accessible navigation and session recovery. Avoid caching private responses on shared reception devices. Verify production email, backup restoration, privacy terms and live calls on real devices. |

## Research and outstanding decisions

[Geez Squad](https://geezsquad.in/) leads with longevity and a trial. The address matches the brief. The site advertises 20+ trainers, weekdays 5 am–11 pm and weekends 6 am–10 pm. The owner selected these hours over the preliminary estimate. Live status, visitor time conversion and the next opening use the Chennai calendar. Trial slots remain separate from opening hours. [Instagram](https://www.instagram.com/geezsquad2.0/) exposed public profile metadata only.

[Cult.fit](https://www.cult.fit/) presents workout formats, centre discovery, a free trial and membership tiers differentiated by class and gym access. For one studio, test a shorter path from a visitor's mobility goal to either a Saligramam trial or a virtual consultation. Show included coaching, frequency and eligibility before checkout. Do not copy its prices.

Other product pages were blocked during research. The following are questions for comparison, without claims about unverified products.

- GymMaster, Mindbody, Glofox, Zen Planner, Virtuagym, Gympik, Gymday and FitnessForce — how do staff resolve a frozen term, denied check-in or full class?
- Trainerize, Everfit, TrueCoach, FitBudd, My PT Hub, PT Distinction and FITTR — how quickly can a coach adjust one plan during a call and inspect adherence?
- Hevy, Strong, Fitbod, JEFIT and Boostcamp — how are previous loads and exercise substitutions preserved?
- HealthifyMe, MyFitnessPal, Cronometer, MacroFactor, Lose It! and YAZIO — how do users correct portions, mixed dishes and uncertain photo estimates?
- Apple Fitness+, Nike Training Club, Peloton, Freeletics, Strava, WHOOP, Oura, Garmin and Fitbit — how do people control sync, recovery data and sharing?
- Examine, Stronger By Science and Renaissance Periodization — how are evidence, review dates and reading levels presented?

**Dependencies** Obtain the Technogym model and a de-identified report before mapping fields. Confirm attendance hardware separately. Verify wearable provider access and platform requirements.

## Product decisions for questions 71–120

These are planning decisions under the delegated brief. They do not authorize spending or production activation.

- **AI and photography.** Keep manual logging fully available. Offer optional meal-photo suggestions with explicit consent, correction of foods and amounts, and no automatic saving or training use. No long-term storage of originals by default. Use coach approval for generated plans. Start with existing deterministic tools. No paid AI tier at launch.
- **Finance.** Use INR and the existing cash, UPI, card and bank-transfer ledger. Preserve history for partial payments, refunds, invoices, commissions and reconciliation. Evaluate Razorpay for India and retain existing Stripe support for eligible online flows. Require verified provider callbacks, deduplication and signed-off tax rules before collecting money. Keep provider, tax identifiers, package amounts and recurrence configurable.
- **Community.** Keep studio challenges and moderated posts. Opt in to sharing achievements. Keep measurements, photographs, nutrition and attendance private. Use in-app and transactional email first. Obtain channel consent before optional push or WhatsApp. Do not send missed-workout alerts.
- **Identity and safety.** Keep the current light theme, graphite call room, lime accents and existing logo. Retain the current adult signup boundary until verified guardian consent, coach safeguarding, age-appropriate calculators and legal review are in place. Require screening before personalized plans, route pain to professional assessment, and make progress photography optional. Keep reception outside health and payroll records.
- **Operations.** Keep Next.js, Prisma, Better Auth, LiveKit and local camera processing. Plan privileged MFA, auditable permission changes, private exports and deletion, and a restoration rehearsal. Test a representative roster before rollout. Avoid external calls carrying member data until provider agreements and retention rules are reviewed.
- **Launch.** Prioritize roster access, membership and scheduling, coach workflow, private communication and nutrition. Pilot with a coach, a receptionist and consenting adult members. Expand after access, accessibility, payment and real-device checks pass. No committed launch date or spending ceiling has been supplied.
