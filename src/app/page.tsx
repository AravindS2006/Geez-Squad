import { Fragment } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Compass,
  Flame,
  Gauge,
  MapPin,
  Phone,
  PlayCircle,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { auth } from '@/lib/auth';
import { BRAND_EVENT_IDS, STUDIO_TIME_ZONE } from '@/lib/brand-moments';
import { loadPublicShowcase } from '@/lib/showcase-server';
import { studioGallery, studioInfo } from '@/lib/landing-content';
import { phoneLink } from '@/lib/contact';
import { PublicShell } from '@/components/landing/public-shell';
import { LegacySections } from '@/components/landing/legacy-sections';
import { TrialButton } from '@/components/landing/trial';
import s from '@/components/landing/front.module.css';

export const metadata = {
  title: 'Personal coaching in Chennai & online',
  description:
    'Build strength and mobility with a Geez Squad coach in Saligramam or live online. Request a trial, join a free quest, or explore the phone companion.',
};

const OVERRIDES = new Set<string>([
  ...BRAND_EVENT_IDS,
  'dawn',
  'morning',
  'afternoon',
  'evening',
  'night',
]);

const PENDING_BIO = 'Designation and profile coming soon.';

const HERO_LEDGER = [
  { value: `${studioInfo.yearsOfExcellence} yrs`, label: 'Coaching track record' },
  { value: '1-on-1', label: 'Studio floor & live online' },
  { value: '0 uploads', label: 'On-device body scan' },
];

const DISCIPLINES = [
  { index: '01', label: 'Strength & power' },
  { index: '02', label: 'Mobility & recovery' },
  { index: '03', label: 'Transformation' },
  { index: '04', label: 'Live online coaching' },
];

const QUEST_STEPS = [
  {
    title: 'Start free',
    text: 'No account or membership needed. Pick a starting option that fits where you are today.',
  },
  {
    title: 'Practise & return',
    text: 'Try this month’s focus solo or with a coach, and come back at your own pace.',
  },
  {
    title: 'Share or request coaching',
    text: 'Share the quest link only — never your contact details or results. Coaching requests are pending until confirmed.',
  },
];

const HERO_QUICK_LINKS = [
  { href: '/explore?view=lab', label: 'Fitness Lab', icon: Gauge },
  { href: '/scan', label: 'Fitness Check', icon: ScanLine },
  { href: '/explore?view=stories', label: 'Member Stories', icon: PlayCircle },
];

const PATHWAYS = [
  {
    index: '01',
    href: '/scan',
    title: 'Fitness check',
    text: '4-minute on-device posture, mobility, balance and strength check. No video uploaded.',
    action: 'Start fitness check',
    icon: ScanLine,
  },
  {
    index: '02',
    href: '/explore?view=lab',
    title: 'Fitness Lab',
    text: 'Calorie, body-fat, heart-rate and strength tools beside the six-test mobility screen.',
    action: 'Open Fitness Lab',
    icon: Gauge,
  },
  {
    index: '03',
    href: '/explore?view=stories',
    title: 'Member stories',
    text: 'Real results, studio reels and transformations from Chennai to Auckland.',
    action: 'Watch member stories',
    icon: PlayCircle,
  },
  {
    index: '04',
    href: '/explore',
    title: 'Coaching & formats',
    text: 'Strength, mobility, transformation, private hours, remote time zones and plans.',
    action: 'Browse coaching',
    icon: Compass,
  },
  {
    index: '05',
    href: '/coaches',
    title: 'Coach directory',
    text: 'Search specialties across the squad and ask about availability with a coach you like.',
    action: 'View coaches',
    icon: Users,
  },
  {
    index: '06',
    href: '/quests',
    title: 'Monthly free quest',
    text: 'Try this month’s coached focus free on your own device — no account needed.',
    action: 'Try free quest',
    icon: Flame,
  },
];

const COMPANION_METRICS = [
  { name: 'Steps', scope: 'READ_STEPS', unit: 'Daily total' },
  { name: 'Sleep', scope: 'READ_SLEEP', unit: 'Whole minutes' },
  { name: 'Active kcal', scope: 'READ_ACTIVE_CALORIES_BURNED', unit: 'Rounded kcal' },
];

const COMPANION_FLOW = ['Choose data', 'Sync or import', 'Share by choice'];

function renderScope(scope: string) {
  const parts = scope.split('_');
  return parts.map((part, index) => (
    <Fragment key={`${part}-${index}`}>
      {part}
      {index < parts.length - 1 && (
        <>
          _<wbr />
        </>
      )}
    </Fragment>
  ));
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
  const params = await searchParams;
  // Signed-in members go to their workspace; admins can still preview the page from Showcase.
  if (session && params.preview !== '1') redirect('/app');
  const requested = typeof params.moment === 'string' ? params.moment : null;
  const override = requested && OVERRIDES.has(requested) ? requested : null;
  const now = new Date();
  const { challenge, gallery, coaches } = await loadPublicShowcase(now);

  const heroShot = gallery[0] ?? studioGallery[0];
  const isFounderShot = heroShot.src === studioGallery[0].src;
  const questMonthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: STUDIO_TIME_ZONE,
  }).format(now);

  const fallbackQuestShot = gallery[1] ?? studioGallery[1];
  const questShot = challenge.photo
    ? {
        src: challenge.photo,
        alt: '',
        focus: '50% 25%',
        unoptimized: challenge.photo.startsWith('/api/') || challenge.photo.startsWith('http'),
      }
    : {
        src: fallbackQuestShot.src,
        alt: fallbackQuestShot.alt,
        focus: fallbackQuestShot.focus ?? '50% 24%',
        unoptimized: fallbackQuestShot.src.startsWith('/api/'),
      };

  const realCoaches = coaches.filter(
    (coach) => !coach.sample && Boolean(coach.photo) && !(isFounderShot && coach.id === 'jeeva'),
  );
  const featuredCoaches = [
    ...realCoaches.filter((coach) => coach.bio && coach.bio !== PENDING_BIO),
    ...realCoaches.filter((coach) => !coach.bio || coach.bio === PENDING_BIO),
  ].slice(0, 3);

  return (
    <PublicShell path="/" now={now} override={override}>
      <LegacySections />

      <section className={s.hero} aria-labelledby="home-title">
        <div className={s.copy}>
          <p className={s.kicker}>
            <span className={s.momentDot} aria-hidden="true" />
            Saligramam, Chennai · Live online
          </p>
          <h1 id="home-title" className={s.headline}>
            <span className="sr-only">Geez Squad. </span>Stronger for
            <br />
            <em>everyday life.</em>
          </h1>
          <p className={s.lead}>
            One-to-one strength and mobility coaching built around what you want to do, from taking
            the stairs to getting back on court.
          </p>
          <div className={s.actions}>
            <TrialButton className={s.primary}>
              Request a free trial <ArrowUpRight size={20} aria-hidden="true" />
            </TrialButton>
            <Link href="/quests" className={s.secondary}>
              Try a free quest <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
          <p className={s.microNote}>
            No account or payment needed. Requesting sends an enquiry — the studio confirms your
            time.
          </p>
          <nav className={s.heroQuickNav} aria-label="Direct shortcuts">
            {HERO_QUICK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} className={s.heroQuickLink}>
                  <span className={s.heroQuickIcon} aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <span className={s.heroQuickLabel}>{item.label}</span>
                  <ArrowUpRight className={s.heroQuickArrow} size={14} aria-hidden="true" />
                </Link>
              );
            })}
          </nav>
          <dl className={s.heroLedger} aria-label="Studio highlights">
            {HERO_LEDGER.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className={s.portraitWrap}>
          <div className={s.portraitAura} aria-hidden="true" />
          <span className={s.portraitCorner} aria-hidden="true" />
          <figure className={s.portrait}>
            <Image
              src={heroShot.src}
              unoptimized={heroShot.src.startsWith('/api/')}
              alt={heroShot.alt}
              fill
              sizes="(max-width: 740px) 94vw, (max-width: 1120px) 48vw, 44vw"
              preload
              style={{ objectPosition: heroShot.focus ?? '50% 16%' }}
            />
            {isFounderShot && (
              <>
                <span className={s.portraitPlate} aria-hidden="true">
                  01 / Founder
                </span>
                <figcaption>
                  <strong>Jeeva Sundaramoorthy</strong>
                  <span>Founder, Geez Squad · ACE · FMTC · HFI</span>
                </figcaption>
              </>
            )}
          </figure>
        </div>
      </section>

      <div className={s.disciplineBar}>
        <ul className={s.disciplineList} aria-label="Core coaching disciplines">
          {DISCIPLINES.map((item) => (
            <li key={item.index}>
              <span className={s.disciplineNum} aria-hidden="true">
                {item.index}
              </span>
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </div>

      <section className={s.questBand} aria-labelledby="quest-band-title">
        <div className={s.questGrid}>
          <div className={s.questBody}>
            <div className={s.questTop}>
              <div className={s.questIntro}>
                <span className={s.questKicker}>This month’s free quest · {questMonthLabel}</span>
                <h2 id="quest-band-title" className={s.questHeading}>
                  {challenge.title}
                </h2>
                <p className={s.questTagline}>{challenge.tagline}</p>
              </div>
              <span className={s.questFreeTag}>Free · No account</span>
            </div>

            <dl className={s.questMeta}>
              <div>
                <dt>Focus goal</dt>
                <dd>{challenge.goal}</dd>
              </div>
              <div>
                <dt>Daily pace</dt>
                <dd>{challenge.dailyTarget}</dd>
              </div>
              {challenge.drills.length > 0 && (
                <div className={s.questDrillsWrap}>
                  <dt>Key drills</dt>
                  <dd>
                    <ul className={s.questDrills}>
                      {challenge.drills.slice(0, 3).map((drill) => (
                        <li key={drill}>{drill}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
              )}
            </dl>

            <div className={s.questActionRow}>
              <Link href="/quests" className={s.questAction}>
                See quest &amp; rules
                <span className={s.arrow} aria-hidden="true">
                  <ArrowUpRight size={20} />
                </span>
              </Link>
              <p className={s.questHonestNote}>
                Track privately on your device. No account needed.
              </p>
            </div>
          </div>

          <figure className={s.questPhoto}>
            <Image
              src={questShot.src}
              unoptimized={questShot.unoptimized}
              alt={questShot.alt}
              fill
              sizes="(max-width: 740px) 90vw, (max-width: 1120px) 42vw, 34vw"
              style={{ objectPosition: questShot.focus }}
            />
          </figure>
        </div>

        <ol className={s.questSteps}>
          {QUEST_STEPS.map((step) => (
            <li key={step.title}>
              <strong>{step.title}</strong>
              <span>{step.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={s.pathwaysSection} aria-labelledby="pathways-title">
        <div className={s.sectionHeadRow}>
          <div className={s.sectionHead}>
            <p className={s.kicker}>Free tools &amp; coaching</p>
            <h2 id="pathways-title" className={s.sectionTitle}>
              Start where <em>you are.</em>
            </h2>
          </div>
          <p className={s.sectionLead}>
            Open any public tool directly, explore coaching formats or browse the squad before you
            ever book a call.
          </p>
        </div>
        <div className={s.pathwaysGrid}>
          {PATHWAYS.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className={s.toolCard}>
                <div className={s.toolTop}>
                  <span className={s.toolIndex} aria-hidden="true">
                    {item.index}
                  </span>
                  <span className={s.toolIcon} aria-hidden="true">
                    <Icon size={19} />
                  </span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
                <span className={s.toolAction}>
                  {item.action} <ArrowUpRight size={16} aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section id="companion" className={s.companionSection} aria-labelledby="companion-title">
        <div className={s.companionGrid}>
          <div className={s.companionCopy}>
            <p className={s.kicker}>
              <Smartphone size={14} aria-hidden="true" />
              Android and iPhone
            </p>
            <h2 id="companion-title" className={s.companionTitle}>
              Your daily numbers,
              <br />
              <em>under your control.</em>
            </h2>
            <p className={s.companionLead}>
              Bring steps, sleep and active calories into your dashboard from Health Connect or
              Apple Health. Choose automatic sync or import a file. Only you decide what your coach
              sees.
            </p>
            <div className={s.companionActions}>
              <Link href="/companion" className={s.companionCta}>
                Explore phone companion <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </div>
            <p className={s.companionNote}>
              Automatic sync requires a compatible companion build and your permission.
            </p>
          </div>

          <aside className={s.companionCard} aria-label="Health Connect companion data summary">
            <div className={s.companionCardHead}>
              <div>
                <span className={s.companionCardEyebrow}>Health Connect · Read-only</span>
                <p className={s.companionCardSub}>7-day local preview · v1 JSON export</p>
              </div>
              <span className={s.offlineBadge}>
                <ShieldCheck size={14} aria-hidden="true" /> Private by default
              </span>
            </div>

            <dl className={s.companionMetrics}>
              {COMPANION_METRICS.map((metric) => (
                <div key={metric.name} className={s.companionMetricRow}>
                  <dt>
                    {metric.name}
                    <span className={s.metricScope}>{renderScope(metric.scope)}</span>
                  </dt>
                  <dd>
                    <span className={s.metricDash} aria-hidden="true">
                      —
                    </span>
                    <span className={s.metricUnit}>{metric.unit}</span>
                  </dd>
                </div>
              ))}
            </dl>

            <ol className={s.companionFlow}>
              {COMPANION_FLOW.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </aside>
        </div>
      </section>

      {featuredCoaches.length >= 2 && (
        <section className={s.coachesSection} aria-labelledby="coaches-title">
          <div className={s.sectionHeadRow}>
            <div className={s.sectionHead}>
              <p className={s.kicker}>The squad</p>
              <h2 id="coaches-title" className={s.sectionTitle}>
                Coached by <em>specialists.</em>
              </h2>
            </div>
            <div className={s.coachesMeta}>
              <p className={s.sectionLead}>
                Strength, mobility, combat conditioning and personal coaching in Saligramam and live
                online.
              </p>
              <Link href="/coaches" className={s.inlineLink}>
                Meet all coaches <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <ul className={s.coachGrid} data-count={featuredCoaches.length}>
            {featuredCoaches.map((coach, index) => {
              const highlight = coach.stats[0]
                ? `${coach.stats[0].value} · ${coach.stats[0].label}`
                : coach.specialties.slice(0, 2).join(' · ');
              const plate = String(index + 1).padStart(2, '0');
              return (
                <li key={coach.id} className={s.coachCard}>
                  <Link href="/coaches" className={s.coachLink}>
                    <div className={s.coachMedia}>
                      <Image
                        src={coach.photo!}
                        unoptimized={coach.photo!.startsWith('/api/')}
                        alt=""
                        fill
                        sizes="(max-width: 740px) 92vw, (max-width: 1120px) 46vw, 31vw"
                        style={{ objectPosition: '50% 10%' }}
                      />
                      <span className={s.coachIndex} aria-hidden="true">
                        {plate}
                      </span>
                    </div>
                    <div className={s.coachCaption}>
                      <span className={s.coachRole}>{coach.title}</span>
                      <h3>{coach.name}</h3>
                      {highlight && <p className={s.coachStat}>{highlight}</p>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className={s.closingBand} aria-labelledby="closing-title">
        <div className={s.closingInner}>
          <div>
            <p className={s.kicker}>Saligramam · Live online</p>
            <h2 id="closing-title" className={s.closingTitle}>
              Ready to move <em>better?</em>
            </h2>
          </div>
          <div className={s.closingActions}>
            <TrialButton className={s.closingPrimary}>
              Arrange a studio or online trial <ArrowUpRight size={18} aria-hidden="true" />
            </TrialButton>
            <Link href="/explore#plans" className={s.closingSecondary}>
              View coaching formats <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section className={s.studioStrip} aria-label="Studio location and hours">
        <div className={s.stripFacts}>
          <span>
            <MapPin size={17} aria-hidden="true" /> {studioInfo.area} · Live online
          </span>
          <span>
            <Clock3 size={17} aria-hidden="true" /> {studioInfo.hours}
          </span>
        </div>
        <div className={s.stripLinks}>
          <Link href="/explore#visit" className={s.stripLink}>
            Visit &amp; directions <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          <a href={phoneLink()} className={s.stripLink}>
            <Phone size={15} aria-hidden="true" /> {studioInfo.phone}
          </a>
        </div>
      </section>
    </PublicShell>
  );
}
