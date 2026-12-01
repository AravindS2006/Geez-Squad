# Deployment cost estimate (1 December 2026)

What Geez Squad costs to run each month on its current stack (Vercel, Neon PostgreSQL,
LiveKit Cloud, Gmail SMTP), including live coaching sessions, and what the public landing page
costs at 10,000 visits a month with the videos served from Vercel as they are today versus
from Cloudflare R2.

**Prices are not from the providers' own pages.** vercel.com, livekit.io and neon.com could not
be reached from the environment this was written in. The rates below come from late-2026 web
search summaries of those pages, and some summaries disagree with each other. Check each
provider's pricing page before you commit. Dollar amounts are USD; rupees use ₹88 per US$.

## What the code uses (measured or read from source)

### LiveKit (live sessions)

Read from `src/components/studio.tsx`, `src/lib/meeting-policy.ts` and `src/lib/class-policy.ts`:

- One LiveKit room per class. The server creates it when the coach starts and deletes it at
  the end. Room-scoped tokens. No recording, no egress, no LiveKit Agents, so none of those
  charges apply. Pose analysis runs on the trainee's device, so it costs no server time.
- Sessions are 1-on-1 by default, with at most 5 trainees (`MAX_CLASS_CLIENTS`).
- Camera: 1280×720 at 24 fps, simulcast in three layers: 180p at 120 kbps, 360p at
  350 kbps, and the top layer at 1.5 Mbps for the coach and 0.9 Mbps for a trainee.
  Adaptive streaming and dynacast are on.
- Subscriptions: a trainee receives the coach's camera at the top layer (plus visible
  classmates at the lowest). The coach receives trainees at 360p, or the top layer for the
  trainee in focus. Video that is off screen is not downloaded.

LiveKit Cloud bills **participant minutes** (each connected person, each minute) and
**downstream data** (what the SFU sends to people). For one 45-minute 1-on-1 session:

| | Upper bound (every layer at its cap) | Typical (about 60% of the caps) |
| --- | --- | --- |
| Participant minutes | 2 × 45 = **90** | 90 |
| Trainee receives coach (1.5 Mbps + audio) | 0.51 GB | 0.31 GB |
| Coach receives trainee in focus (0.9 Mbps + audio) | 0.31 GB | 0.19 GB |
| **Data per session** | **0.83 GB** | **0.5 GB** |

A full squad session (coach and 5 trainees, 45 minutes) is 270 participant minutes and about
3.5 GB at the caps.

### Vercel (app, API, landing page)

- Region `sin1`, two daily/weekly crons, and the Next.js server rendering the landing page
  on every visit.
- In a live room, each person's browser polls the class snapshot about every 3 s, and the
  trainee also sends count summaries. That is roughly 1,500–2,200 function calls for a
  45-minute 1-on-1 session.
- The visitor counter now sends **one** small beacon per page view. Before this change it
  also sent section, minute-ping and engaged-time beacons, about 5–15 per visit, each with a
  database write.

### Landing page transfer per visit (measured)

Measured with Chromium on a phone-sized screen against the production build
(`next start`, compressed). The figures are bytes received:

| Visit | Video | Images | Scripts | HTML, CSS, fonts | **Total** |
| --- | --- | --- | --- | --- | --- |
| Leaves after the first screen | 0 | 0.5 MB | 0.8 MB | 0.9 MB | **2.3 MB** |
| Scrolls the whole page (silent previews play) | 2.2 MB | 0.8 MB | 0.8 MB | 0.9 MB | **4.8 MB** |
| Scrolls and opens one member story | 7.7 MB | 0.8 MB | 0.8 MB | 0.9 MB | **10.2 MB** |

The video library in `public/videos` totals 121 MB: 22 full clips (about 5.4 MB each), 22
five-second previews (2.9 MB in all) and posters (0.9 MB).

**Assumed visit mix:** 50% leave after the first screen, 35% scroll the page and 15% open a
story. That averages **4.33 MB per visit, of which 1.94 MB is video**.

## Landing page: 10,000 visits a month

| | Videos on Vercel (today) | Videos on Cloudflare R2 |
| --- | --- | --- |
| Vercel data transfer | 10,000 × 4.33 MB = **43 GB** | 10,000 × 2.39 MB = **24 GB** |
| R2 data out | — | 19 GB, **free** (R2 charges no egress) |
| R2 storage | — | 0.12 GB of the 10 GB free |
| R2 reads (Class B) | — | about 0.3 million (range requests) of the 10 million free |
| Vercel Pro (1 TB of transfer included) | covered, **$0 extra** | covered, **$0 extra** |
| Domain for R2 (r2.dev is rate-limited and meant for development only) | — | about $10–12 a year (≈ ₹80–100 a month) |
| **Extra cost** | **$0** | **≈ $1 a month for the domain** |

**At 10,000 visits there is no saving from moving to R2.** Both fit inside the 1 TB that
Vercel Pro includes. When R2 starts to pay off:

- Videos on Vercel fill the 1 TB at about **230,000 visits a month**. With videos on R2,
  that happens at about **420,000 visits a month**.
- Past that, each additional 10,000 visits costs about **$6.50** with videos on Vercel
  (43 GB × $0.15/GB) and **$3.60** with them on R2.
- On the free Hobby plan (100 GB), the limit would be about 23,000 visits a month with the
  videos on Vercel, or 42,000 with them on R2. Hobby is for personal, non-commercial use,
  though, so a studio business should run on Pro either way.

Moving the videos to R2 has benefits besides cost. It takes 121 MB of video out of the Git
repository and out of every Vercel deployment, so builds and clones get faster. It also lets
you add or replace videos without a redeploy. The work involved: upload to an R2 bucket on a
custom domain, point `videoSrc`, `previewSrc` and `posterSrc` in `src/lib/landing-videos.ts`
at that domain, allow it in the media and image rules in `src/lib/content-security-policy.ts`,
and allow range requests (CORS) on the bucket.

## Live sessions: LiveKit by volume

Plans as reported in late 2026:

- **Build** (free): 5,000 participant minutes and 50 GB a month.
- **Ship** ($50/month): 150,000 minutes and 250 GB. Beyond that, $0.0005 a minute and
  $0.12/GB.
- **Scale** ($500/month): 1.5 million minutes and 3 TB.

| 45-minute 1-on-1 sessions a month | Participant minutes | Data (typical to upper bound) | Plan | **LiveKit cost** |
| --- | --- | --- | --- | --- |
| up to 50 | up to 4,500 | 25–42 GB | Build | **$0** |
| 200 | 18,000 | 100–166 GB | Ship | **$50** |
| 400 | 36,000 | 200–332 GB | Ship plus up to 82 GB of extra data | **$50–60** |
| 1,000 | 90,000 | 500–830 GB | Ship plus 250–580 GB of extra data | **$80–120** |

For scale: 5 coaches × 4 online clients × 3 sessions a week is about 260 sessions a month,
which puts the studio on Ship at $50.

Live sessions also use Vercel and Neon. About 2,000 function calls per session comes to
roughly 0.8 million calls and a few hours of CPU at 400 sessions a month. That stays inside
the $20 Pro usage credit.

## Database: Neon

Reported plans: **Free** has 100 compute-hours (CU-hours) and 1 GB per project. **Launch**
is $0.106 per CU-hour plus $0.35 per GB-month, with no minimum.

Every landing visit and every live-room poll queries the database, so with steady traffic
the database is rarely idle long enough to suspend. At the smallest size (0.25 CU), being
awake 15–18 hours a day uses about 115–135 CU-hours a month. That is **above the Free
allowance, and on Free the compute is suspended when the allowance runs out.** Plan on
**Launch at about $12–16 a month** once real traffic arrives. Storage stays well under 1 GB.
The visitor table now grows by about one row per page view, roughly 10 MB a month at 10,000
visits.

## Monthly total

| | Getting started | Typical studio | Busy studio |
| --- | --- | --- | --- |
| Landing visits a month | 10,000 | 10,000 | 50,000 |
| Live 1-on-1 sessions a month | up to 50 | about 260 | about 1,000 |
| Vercel Pro (1 seat) | $20 | $20 | $20 |
| Neon | $0 Free (risk of suspension) | ≈ $15 Launch | ≈ $16 Launch |
| LiveKit Cloud | $0 Build | $50 Ship | $80–120 Ship |
| Email (Gmail SMTP, up to 500 a day) | $0 | $0 | $0 |
| Videos on R2 instead of Vercel (domain) | +$1 | +$1 | +$1 |
| **Total (videos on Vercel)** | **≈ $20 (₹1,760)** | **≈ $85 (₹7,500)** | **≈ $116–156 (₹10,200–13,700)** |

The new coach logbook, food model and calorie estimates run in the app itself. They call no
paid API, so they add nothing to these totals.

## Biggest levers

1. **LiveKit data** is the cost that grows fastest with sessions. Lowering the coach's top
   layer from 1.5 to 1.0 Mbps cuts about 20% of per-session data.
2. **Neon awake time**: caching the landing page's showcase query, instead of reading the
   database on every visit, lets the database suspend between visits.
3. **R2 for videos** matters only above about 230,000 visits a month (or on Hobby). Below
   that its value is a smaller repository and faster deploys, not lower bills.

## Sources (search summaries; check the official pages)

- LiveKit: [micdrop.dev](https://micdrop.dev/blog/livekit-pricing),
  [forasoft.com](https://www.forasoft.com/learn/ai-for-video-engineering/articles-ai/livekit-realtime-ai-meeting-assistant-news-pricing),
  [apicostcalc.com](https://apicostcalc.com/livekit.html), [dasha.ai](https://dasha.ai/blog/livekit-pricing).
  Official page: https://livekit.io/pricing
- Vercel: [flexprice.io](https://flexprice.io/blog/vercel-pricing-breakdown),
  [massivegrid.com](https://massivegrid.com/blog/vercel-pricing-explained-2026/),
  [stork.ai](https://www.stork.ai/blog/vercel-pricing-2026). Official page: https://vercel.com/pricing
- Cloudflare R2: [R2 pricing](https://developers.cloudflare.com/r2/pricing),
  [public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/),
  [limits](https://developers.cloudflare.com/r2/platform/limits).
- Neon: [neon.com/pricing](https://neon.com/pricing),
  [swyftstack.com](https://swyftstack.com/blog/neon-pricing-explained).
