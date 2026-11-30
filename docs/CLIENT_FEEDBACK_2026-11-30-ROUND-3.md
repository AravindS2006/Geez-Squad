# Client feedback, round 3: 30 November 2026

Third round of studio feedback, on top of `CLIENT_FEEDBACK_2026-11-30.md`. Where this file and
that one disagree, this one wins (for example, the hero's Gear set is back).

## What was asked, and what "done" means

| Request | Done means | Where |
| --- | --- | --- |
| Assistant icon not showing | The "Ask Geez" launcher shows the G mark (same artwork as `public/icon.svg`) on every screen size. Root cause: the phone rule `.launcher span { display: none }` also hid the logo span, leaving an empty circle | `assistant/assistant.tsx`, `assistant.module.css`, `geez-mark.tsx` |
| Assistant shows other users' chat | Root cause was the in-app chat: a slow thread response for person A landed after the member opened person B and replaced B's thread. Threads now clear on switch and a response for anyone other than the open person is dropped (also errors and failed sends). The assistant keeps the visitor's name in memory for the visit only, never in browser storage, so a shared phone or the reception tablet never greets the next person by someone else's name | `messages.tsx`, `assistant/assistant.tsx` |
| Name option not visible | The name is the first question, with a visible "Your name" label; the panel follows the visual viewport so the phone keyboard never covers the field; the app-wide field style no longer restyles the assistant's fields | `assistant/assistant.tsx`, `assistant.module.css`, `theme.css` |
| Better assistant | Greets by name and time of day, encourages between steps, accepts a typed question (routed to the closest topic, with the safety tip for pain), a WhatsApp shortcut in the header, Copy for the message, a one-time "Hi there" nudge, white variant on the white landing theme | `assistant-flow.ts` (`NAME_STEP`, `assistantGreeting`, `assistantCheer`, `guessTopic`) |
| Logo: animate equipment, diet, emotions | Each of the five circles flips through equipment → food → mood glyphs in a staggered 9 s wave with a light sweep; reduced motion shows the equipment glyphs still | `geez-logo.tsx`, `geez-logo.module.css` |
| Animated equipment icons in the hero | Hero circles cycle Fuel → Gear → Mood; Gear is dumbbell lift, kettlebell swing, barbell press, skipping rope and battle ropes, each animated | `landing/orbit-icons.tsx`, `landing.module.css` |
| More attractive, active landing | "Your plan in 30 seconds": a three-tap program finder (goal, experience, where → program, rhythm, coach type, pre-filled trial booking) and a burn meter (workout, minutes, weight → kcal count-up, flame, Chennai food equivalents); pointer spotlight in the hero; sections rise in on scroll where supported | `landing/program-finder.tsx`, `landing/burn-meter.tsx`, `program-finder.ts`, `calorie-math.ts`, `hero-spotlight.tsx` |
| Who we are: animated, social images | Rotating photo stage (cross-fade + Ken Burns), thumbnails, source badge per photo (studio, Instagram, Facebook, Google, Maps), pause button, live tiles for Instagram, Google Maps and Google reviews (Facebook once its URL is set) | `landing/studio-gallery.tsx`, `landing-content.ts` (`studioGallery`, `studioInfo.facebook`) |
| PWA on login, not on landing | The landing page never shows an install prompt; the login page has a "Get the Geez Squad app" card: one-tap install where the browser supports it, otherwise the exact steps for iPhone Safari, other iPhone browsers and Android/desktop; hidden once installed. The floating suggestion only appears inside `/app`. The browser's install event is captured at load in a shared store, so the card works even when the event fired earlier | `install-app-card.tsx`, `pwa-install-store.ts`, `app-install.tsx`, `auth-form.tsx` |
| White theme on the landing page | Sun/moon toggle in the header; the choice is kept in the `geez-landing-theme` cookie and rendered on the server (no flash); photo cards and the challenge card stay dark islands; also applies on `/coaches` and to the assistant | `landing/moment.tsx`, `landing-theme.ts`, `landing.module.css` |
| 20+ coaches | The built-in roster is the four real coaches plus 18 mockup profiles (shared posed mockup portrait, placeholder bio, "Sample" tag). New public directory at `/coaches` with search and specialty filters; the landing roster links to it. "Start from current coaches" in Showcase copies only the real four | `landing-content.ts` (`mockupCoaches`, `allCoaches`), `public/coaches/mockup-pose.svg`, `src/app/coaches/page.tsx`, `coach-showcase.tsx` |
| Clear calorie tracking | Nutrition opens with a Calories panel: calories left (or over) against the daily target in a ring, eaten/target/left, calories per meal, the last seven days as a chart with a 7-day average and on-target days, entries without calories called out, and a target estimator (Mifflin–St Jeor × activity × goal) that fills and saves the existing target only when the member chooses "Use this target" | `calorie-tracker.tsx`, `calorie-math.ts`, `nutrition-manager.tsx` |

## Contracts

- Nutrition stays private by default. The calorie panel reads the journal the existing
  `GET /api/nutrition` already authorized and saves targets through the existing
  `POST /api/nutrition` (`requireNutritionAccess` inside the transaction). No API change.
- Calorie numbers (burn meter, food equivalents, target estimate) are estimates for coaching
  conversations, labelled as such on screen; not medical or clinical measures.
- The theme cookie holds only `light` or `dark`; anything else renders dark.
- Mockup coaches are always `sample: true` and show the "Sample" tag. When the studio has
  configured coaches in Administration → Showcase, those replace the built-in roster entirely
  (as before), so add the rest of the team there.

## Owner actions

1. Send the AI-generated common-pose portraits and the real names and bios; replace the mockups
   in Showcase (or `mockupCoaches` in `landing-content.ts`).
2. Add the studio's social photos: save them as `.webp` under `public/images/social/` and list
   them in `studioGallery` with their `source` (and `href` to the post if wanted).
3. Set `studioInfo.facebook` to the Facebook page URL to show the Facebook tile.

## Verification

See the pull request for exact commands and results.

## Not verified

- Real phones (iPhone Safari keyboard behaviour, Android install prompt). The install prompt
  only fires on a production build served over HTTPS with the service worker registered.
- PostgreSQL and hosted deployment.
