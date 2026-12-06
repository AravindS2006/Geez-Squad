import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  ArrowUpRight,
  CalendarCheck,
  ClipboardCheck,
  Clock3,
  Dumbbell,
  Globe2,
  HeartHandshake,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ScanLine,
  Sparkles,
  Trophy,
  Users,
  Utensils,
  Gauge,
} from 'lucide-react';
import { auth } from '@/lib/auth';
import { brandMoment, STUDIO_TIME_ZONE, BRAND_EVENT_IDS } from '@/lib/brand-moments';
import { plans, programs, studioInfo } from '@/lib/landing-content';
import { mailLink, phoneLink, whatsappLink } from '@/lib/contact';
import { loadPublicShowcase } from '@/lib/showcase-server';
import { MomentProvider, MomentRibbon, ThemeToggle } from '@/components/landing/moment';
import { LANDING_THEME_COOKIE, landingTheme } from '@/lib/landing-theme';
import { HeroSpotlight } from '@/components/landing/hero-spotlight';
import { StudioGallery } from '@/components/landing/studio-gallery';
import { FitnessLab } from '@/components/landing/fitness-lab/fitness-lab';
import { FlagBackdrop } from '@/components/landing/flag-backdrop';
import { Testimonials } from '@/components/landing/testimonials';
import { COUNTRIES } from '@/components/country-flags';
import { MovementExplorer } from '@/components/landing/movement-explorer';
import { CoachShowcase } from '@/components/landing/coach-showcase';
import { ChallengeBoard } from '@/components/landing/challenge-board';
import { WorldClock } from '@/components/landing/world-clock';
import { InstagramGlyph, WhatsAppGlyph } from '@/components/landing/social-icons';
import { AssistantButton, AssistantProvider } from '@/components/assistant/assistant';
import {
  HeroReelWall,
  MemberStories,
  SquadLife,
  StarSessions,
} from '@/components/landing/video-showcase';
import { interleaveReels } from '@/lib/landing-videos';
import { SiteTracker } from '@/components/site-tracker';
import { MotionGovernor } from '@/components/landing/motion-governor';
import { GeezLogo } from '@/components/geez-logo';
import { ScanTeaser } from '@/components/landing/scan-teaser';
import s from '@/components/landing/landing.module.css';

const OVERRIDES = new Set<string>([
  ...BRAND_EVENT_IDS,
  'dawn',
  'morning',
  'afternoon',
  'evening',
  'night',
]);

const MARQUEE = [
  'Mobility',
  'Strength',
  'Transformation',
  'HIIT',
  'Yoga & recovery',
  'Personal training',
  'Athlete performance',
  'Nutrition',
];

const AUDIENCE = [
  'First-timers',
  'Professionals',
  'Women',
  'Athletes',
  '50-plus',
  'Online clients',
  'Public figures',
];

const METHOD = [
  {
    n: '01',
    title: 'Mobilise',
    text: 'Every session opens with guided mobility for ankles, hips, spine and shoulders, so your body is ready to work.',
  },
  {
    n: '02',
    title: 'Strengthen',
    text: 'Squat, hinge, push, pull and carry, progressed week by week with a coach watching every rep.',
  },
  {
    n: '03',
    title: 'Recover & fuel',
    text: 'Stretching, sleep and practical nutrition tracked alongside training, so results last.',
  },
];

const STUDIO_FEATURES = [
  {
    icon: Gauge,
    title: 'Mobility screen on day one',
    text: 'Six coach-scored tests give you a Geez mobility score, re-checked as you improve.',
  },
  {
    icon: ClipboardCheck,
    title: 'Coach-logged floor sessions',
    text: 'Your coach logs every set on the studio floor, so your history is complete without you touching your phone.',
  },
  {
    icon: ScanLine,
    title: 'Front-desk check-in',
    text: 'Type the studio’s daily code and your visit lands on your attendance calendar.',
  },
  {
    icon: Lock,
    title: 'Private one-on-one hours',
    text: 'Discreet sessions with the studio to yourself, for anyone who wants privacy.',
  },
];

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
  const initial = brandMoment(now, STUDIO_TIME_ZONE, override);
  const showcase = await loadPublicShowcase(now);
  const whatsapp = whatsappLink('Hi Geez Squad! I would like to start training.');
  const instagram = `https://www.instagram.com/${studioInfo.instagram}/`;
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(studioInfo.mapsQuery)}`;
  const reviews = `https://www.google.com/search?q=${encodeURIComponent(`${studioInfo.mapsQuery} reviews`)}`;
  const word = 'GEEZ SQUAD';
  const heroReels = interleaveReels(
    [showcase.videos.story, showcase.videos.squad, showcase.videos.star],
    12,
  );
  const theme = landingTheme((await cookies()).get(LANDING_THEME_COOKIE)?.value);
  return (
    <MomentProvider initial={initial} override={override} initialTheme={theme}>
      <AssistantProvider>
        <a href="#main" className={s.skip}>
          Skip to content
        </a>
        <header className={s.header}>
          <Link href="/" className={s.brand} aria-label="Geez Squad home">
            <GeezLogo tone="light" size="md" label="" variant="flags" />
          </Link>
          <nav aria-label="Main navigation" className={s.nav}>
            <a href="#about">About</a>
            <a href="#programs">Programs</a>
            <a href="#scan">Fitness check</a>
            <a href="#lab">Fitness Lab</a>
            <a href="#coaches">Coaches</a>
            <a href="#stories">Results</a>
            <a href="#online">Online</a>
            <a href="#visit">Visit</a>
          </nav>
          <div className={s.headerActions}>
            <ThemeToggle />
            <Link className={s.loginLink} href="/login">
              Member login
            </Link>
            <AssistantButton className={s.ctaSmall} preset={{ intent: 'demo' }}>
              Free trial
            </AssistantButton>
          </div>
        </header>
        <main id="main">
          <section className={`${s.hero} ${s.heroCine}`} aria-labelledby="hero-title">
            <HeroSpotlight />
            <div className={s.heroCopy}>
              <p className={s.heroEyebrow}>
                <span className={s.heroFlags} aria-hidden="true">
                  {COUNTRIES.map(({ id, Flag }) => (
                    <span key={id}>
                      <Flag />
                    </span>
                  ))}
                </span>
                {studioInfo.area} · live online in 5 countries
              </p>
              <h1 id="hero-title" className={s.heroTitle}>
                <span className="sr-only">Geez Squad: </span>
                <span className={s.heroLine}>Move better.</span>{' '}
                <span className={s.heroLine}>
                  Get <em>stronger.</em>
                </span>{' '}
                <span className={s.heroLine}>Live unstoppable.</span>
              </h1>
              <p className={s.heroLead}>
                Mobility-first strength coaching for real people: first-timers, busy professionals,
                parents, athletes and the 50-plus crowd. One-on-one in our Chennai studio or{' '}
                <em>live online</em>, wherever you are. Film stars train with us too.
              </p>
              <ul className={s.audience} aria-label="Who trains with us">
                {AUDIENCE.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <div className={s.heroActions}>
                <AssistantButton className={s.ctaLimeLarge} preset={{ intent: 'demo' }}>
                  Book a free trial <ArrowUpRight size={20} aria-hidden="true" />
                </AssistantButton>
                <Link className={s.ctaGhostLarge} href="/scan">
                  <ScanLine size={18} aria-hidden="true" /> Free fitness check
                </Link>
              </div>
              <ul className={s.proof} aria-label="Why Geez Squad">
                <li>
                  <b>{studioInfo.yearsOfExcellence}</b> years coaching
                </li>
                <li>
                  <b>1-on-1</b> every session
                </li>
                <li>
                  <b>5</b> countries online
                </li>
              </ul>
            </div>
            <HeroReelWall videos={heroReels} />
          </section>

          <section className={s.flagBand} aria-labelledby="squad-title">
            <div className={s.wordmarkStage}>
              <FlagBackdrop />
              <p className={s.wordmark} aria-hidden="true">
                {word.split('').map((letter, i) => (
                  <span
                    key={`${letter}${i}`}
                    className={letter === ' ' ? s.wordGap : s.letter}
                    style={{ '--i': i } as React.CSSProperties}
                  >
                    {letter === ' ' ? '' : letter}
                  </span>
                ))}
              </p>
            </div>
            <h2 id="squad-title" className={s.flagBandTitle}>
              One squad. <em>Five countries.</em>
            </h2>
            <ul className={s.countries} aria-label="Where our clients train">
              {COUNTRIES.map(({ id, name, city, Flag }) => (
                <li key={id}>
                  <span className={s.countryFlag} aria-hidden="true">
                    <Flag />
                  </span>
                  <span>
                    <b>{city}</b>
                    <small>{name}</small>
                  </span>
                </li>
              ))}
            </ul>
            <MomentRibbon />
          </section>

          <div className={s.marquee} aria-hidden="true">
            <div className={s.marqueeTrack}>
              {[...MARQUEE, ...MARQUEE].map((item, i) => (
                <span key={`${item}-${i}`}>
                  {item}
                  <i />
                </span>
              ))}
            </div>
          </div>

          <section className={s.section} id="about" aria-labelledby="about-title">
            <div className={s.aboutGrid}>
              <StudioGallery
                shots={showcase.gallery}
                years={studioInfo.yearsOfExcellence}
                instagram={studioInfo.instagram}
                facebook={studioInfo.facebook}
                maps={maps}
                reviews={reviews}
                area={studioInfo.area}
              />
              <div className={s.aboutCopy}>
                <span className={s.kicker}>Who we are</span>
                <h2 id="about-title" className={s.display}>
                  We are <em>different</em>
                </h2>
                <p>
                  At <b>Geez Squad</b>, we don’t just build bodies. We forge champions. Every person
                  carries untapped potential, and our job is to unleash it.
                </p>
                <p>
                  Founded on <b>discipline, community and relentless pursuit</b>, we have
                  transformed hundreds of lives through science-backed training and personal
                  programming, from first-timers to film stars.
                </p>
                <ul className={s.aboutFeatures}>
                  <li>
                    <Dumbbell size={20} aria-hidden="true" />
                    <strong>State-of-the-art equipment</strong>
                    <span>Machines and free weights for every training style</span>
                  </li>
                  <li>
                    <Users size={20} aria-hidden="true" />
                    <strong>Expert coaching</strong>
                    <span>Certified trainers with proven track records</span>
                  </li>
                  <li>
                    <Lock size={20} aria-hidden="true" />
                    <strong>Private & discreet</strong>
                    <span>Private one-on-one hours, on request</span>
                  </li>
                  <li>
                    <Utensils size={20} aria-hidden="true" />
                    <strong>Nutrition support</strong>
                    <span>Meal plans that fuel your transformation</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          <section className={s.section} id="method" aria-labelledby="method-title">
            <div className={s.sectionHead}>
              <span className={s.kicker}>The Geez method</span>
              <h2 id="method-title" className={s.display}>
                Move well. <em>Then move heavy.</em>
              </h2>
              <p>
                Mobility training and strength workouts, in that order. We open up how your body
                moves, then load it with a coach beside you, so you get stronger without getting
                hurt.
              </p>
            </div>
            <ol className={s.methodSteps}>
              {METHOD.map((step) => (
                <li key={step.n}>
                  <span>{step.n}</span>
                  <strong>{step.title}</strong>
                  <p>{step.text}</p>
                </li>
              ))}
            </ol>
            <MovementExplorer />
          </section>

          <section className={s.sectionFlush} id="programs" aria-labelledby="programs-title">
            <div className={s.sectionHeadRow}>
              <h2 id="programs-title" className={s.display}>
                Our <em>programs</em>
              </h2>
              <p>Every program is coached in person at the studio and available online.</p>
            </div>
            <ol className={s.programs}>
              {programs.map((program, index) => (
                <li key={program.id} className={s.program}>
                  <span className={s.programNumber}>{String(index + 1).padStart(2, '0')}</span>
                  <span className={s.programTag}>{program.tag}</span>
                  <h3>{program.name}</h3>
                  <p>{program.text}</p>
                  <AssistantButton
                    className={s.programLink}
                    preset={{ intent: 'demo', program: program.name }}
                    ariaLabel={`Explore ${program.name}`}
                  >
                    Explore <ArrowUpRight size={15} aria-hidden="true" />
                  </AssistantButton>
                </li>
              ))}
            </ol>
          </section>

          <section
            className={`${s.section} ${s.scanSection}`}
            id="scan"
            aria-labelledby="scan-title"
          >
            <ScanTeaser />
          </section>

          <section className={`${s.section} ${s.labSection}`} id="lab" aria-labelledby="lab-title">
            <div className={s.sectionHead}>
              <span className={s.kicker}>Free for every visitor</span>
              <h2 id="lab-title" className={s.display}>
                The Geez <em>Fitness Lab</em>
              </h2>
              <p>
                Screen your mobility with the six tests our coaches use, run the numbers on
                calories, body fat, heart-rate zones and strength, and build a training week or a
                daily mobility routine you can follow along with right here.
              </p>
            </div>
            <FitnessLab />
          </section>

          <section className={s.section} id="coaches" aria-labelledby="coaches-title">
            <div className={s.sectionHeadRow}>
              <h2 id="coaches-title" className={s.display}>
                Elite <em>trainers</em>
              </h2>
              <p>
                Our coaches are mentors, scientists and motivators who have dedicated their lives to
                human performance. Each holds certifications and years of in-the-trenches
                experience.
              </p>
            </div>
            <CoachShowcase coaches={showcase.coaches} />
          </section>

          <section className={s.sectionLight} id="studio" aria-labelledby="studio-title">
            <div className={s.studioGrid}>
              <div>
                <span className={s.kickerDark}>In the studio</span>
                <h2 id="studio-title" className={s.displayDark}>
                  Natural coaching, on the studio floor
                </h2>
                <p>
                  Geez Squad is a studio first. The app quietly supports your coach in the room, so
                  every visit counts and nothing gets lost between sessions.
                </p>
                <AssistantButton className={s.ctaInk} preset={{ intent: 'demo', place: 'studio' }}>
                  Book a studio visit <ArrowUpRight size={18} aria-hidden="true" />
                </AssistantButton>
              </div>
              <ul className={s.studioFeatures}>
                {STUDIO_FEATURES.map((feature) => (
                  <li key={feature.title}>
                    <span>
                      <feature.icon size={22} aria-hidden="true" />
                    </span>
                    <strong>{feature.title}</strong>
                    <p>{feature.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section id="stars" aria-labelledby="stars-title">
            <StarSessions videos={showcase.videos.star} celebrities={showcase.celebrities} />
          </section>

          <section className={s.section} id="stories" aria-labelledby="stories-title">
            <div className={s.sectionHeadRow}>
              <h2 id="stories-title" className={s.display}>
                Real people. <em>Real results.</em>
              </h2>
              <p>Members at the studio and online, from Chennai to Auckland, in their own words.</p>
            </div>
            <MemberStories videos={showcase.videos.story} />
            <Testimonials items={showcase.testimonials} />
          </section>

          <section className={s.section} id="online" aria-labelledby="online-title">
            <div className={s.sectionHeadRow}>
              <h2 id="online-title" className={s.display}>
                Train from <em>anywhere</em>
              </h2>
              <p>
                Clients in Dubai, London, New York, San Francisco and Sydney train live with the
                same coaches. Your session times always show in your own time zone.
              </p>
            </div>
            <WorldClock
              openHour={studioInfo.openHour}
              closeHour={studioInfo.closeHour}
              initialNow={now.toISOString()}
            />
          </section>

          <section className={s.sectionFlush} id="plans" aria-labelledby="plans-title">
            <h2 id="plans-title" className={s.visuallyHidden}>
              Coaching plans
            </h2>
            <ol className={s.plans}>
              {plans.map((plan) => (
                <li key={plan.id} className={s.plan} data-highlight={plan.highlight || undefined}>
                  <span className={s.planBadge}>{plan.badge}</span>
                  <h3>{plan.name}</h3>
                  <p>{plan.text}</p>
                  <ul>
                    {plan.features.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                  <AssistantButton
                    className={s.planCta}
                    preset={{
                      intent: 'pricing',
                      plan: plan.name,
                      ...(plan.id === 'online' ? { place: 'online' } : {}),
                    }}
                    ariaLabel={`Get your quote for ${plan.name}`}
                  >
                    Get your quote
                  </AssistantButton>
                </li>
              ))}
            </ol>
          </section>

          <section className={s.section} id="challenges" aria-labelledby="challenges-title">
            <div className={s.sectionHeadRow}>
              <h2 id="challenges-title" className={s.display}>
                Challenges & legends
              </h2>
              <p>
                A new challenge every month, open to everyone. Join in a few taps, kick off at the
                studio, and climb the leaderboard inside the app.
              </p>
            </div>
            <ChallengeBoard
              challenge={showcase.challenge}
              nextChallenge={showcase.nextChallenge}
              achievers={showcase.achievers}
              achieversMonth={showcase.achieversMonth}
              initialNow={now.toISOString()}
              location={`Geez Squad, ${studioInfo.area}`}
            />
          </section>

          <section className={s.section} id="squad-life" aria-labelledby="squad-life-title">
            <div className={s.sectionHeadRow}>
              <h2 id="squad-life-title" className={s.display}>
                Inside the squad
              </h2>
              <p>
                Challenges, coach awards and everyday energy from the studio floor. This is what
                training here feels like.
              </p>
            </div>
            <SquadLife videos={showcase.videos.squad} />
          </section>

          <section className={s.section} id="community" aria-labelledby="community-title">
            <div className={s.communityGrid}>
              <div>
                <span className={s.kicker}>The Geez community</span>
                <h2 id="community-title" className={s.display}>
                  A squad that shows up
                </h2>
                <p className={s.sectionText}>
                  Share wins, cheer each other on, join monthly challenges and message your coach
                  directly, all inside your Geez Squad app.
                </p>
                <ul className={s.featureList}>
                  {[
                    {
                      icon: Sparkles,
                      title: 'Wins feed',
                      text: 'Post PRs, progress and questions.',
                    },
                    {
                      icon: HeartHandshake,
                      title: 'Kudos',
                      text: 'React with 🔥 💪 👏 and comment.',
                    },
                    { icon: Trophy, title: 'Challenges', text: 'Monthly goals and leaderboards.' },
                    {
                      icon: MessageCircle,
                      title: 'Coach chat',
                      text: 'Private messages with your coach.',
                    },
                    {
                      icon: CalendarCheck,
                      title: 'Your calendar',
                      text: 'Visits, check-ins and workouts at a glance.',
                    },
                    {
                      icon: Globe2,
                      title: 'Your time zone',
                      text: 'Online sessions shown in local time.',
                    },
                  ].map((f) => (
                    <li key={f.title}>
                      <f.icon size={18} aria-hidden="true" />
                      <div>
                        <strong>{f.title}</strong>
                        <p>{f.text}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                <Link className={s.ctaGhost} href="/demo">
                  Try the sample app
                </Link>
              </div>
              <div className={s.feed} aria-label="Illustration of the community feed">
                {[
                  {
                    who: 'SR',
                    name: 'Squad member',
                    kind: 'Win',
                    text: 'Touched my toes for the first time in years. Mobility work is magic! 🙌',
                    kudos: 48,
                  },
                  {
                    who: 'CO',
                    name: 'Coach',
                    kind: 'Challenge',
                    text: 'Day 12 of the Mobility Advent: world’s greatest stretch × 3 rounds. Who’s in?',
                    kudos: 31,
                  },
                  {
                    who: 'AK',
                    name: 'Squad member',
                    kind: 'Progress',
                    text: 'Down 4 kg this month and my knees feel better than ever.',
                    kudos: 64,
                  },
                ].map((post, i) => (
                  <article
                    key={post.text}
                    className={s.feedPost}
                    style={{ '--i': i } as React.CSSProperties}
                  >
                    <span className={s.feedAvatar} aria-hidden="true">
                      {post.who}
                    </span>
                    <div>
                      <div className={s.feedMeta}>
                        <strong>{post.name}</strong>
                        <span className={s.feedKind}>{post.kind}</span>
                      </div>
                      <p>{post.text}</p>
                      <div className={s.feedReacts}>
                        <span>🔥 {post.kudos}</span>
                        <span>💪 {Math.round(post.kudos / 2)}</span>
                        <span>👏 {Math.round(post.kudos / 3)}</span>
                      </div>
                    </div>
                  </article>
                ))}
                <small className={s.feedNote}>Illustration · real posts live inside the app</small>
              </div>
            </div>
          </section>

          <section className={s.sectionLight} id="visit" aria-labelledby="visit-title">
            <div className={s.visitGrid}>
              <div>
                <span className={s.kickerDark}>Visit the studio</span>
                <h2 id="visit-title" className={s.displayDark}>
                  Find us in {studioInfo.area}
                </h2>
                <ul className={s.visitFacts}>
                  <li>
                    <MapPin size={18} aria-hidden="true" /> {studioInfo.area}
                  </li>
                  <li>
                    <Clock3 size={18} aria-hidden="true" /> {studioInfo.hours}
                  </li>
                  <li>
                    <Phone size={18} aria-hidden="true" />
                    <a href={phoneLink()}>{studioInfo.phone}</a>
                  </li>
                  <li>
                    <Mail size={18} aria-hidden="true" />
                    <a href={mailLink('Geez Squad enquiry')}>{studioInfo.email}</a>
                  </li>
                </ul>
              </div>
              <div className={s.visitActions}>
                <a className={s.ctaInk} href={maps} target="_blank" rel="noopener noreferrer">
                  <MapPin size={18} aria-hidden="true" /> Open in Maps
                </a>
                <a
                  className={s.ctaWhatsApp}
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppGlyph /> WhatsApp us
                </a>
                <a
                  className={s.ctaOutlineDark}
                  href={instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <InstagramGlyph /> @{studioInfo.instagram}
                </a>
              </div>
            </div>
          </section>

          <section className={s.finalCta} aria-labelledby="cta-title">
            <GeezLogo tone="light" size="lg" animated label="" variant="flags" />
            <h2 id="cta-title" className={s.display}>
              Your squad <em>is waiting</em>
            </h2>
            <p>Come as you are. Move a little better every week.</p>
            <div className={s.heroActions}>
              <AssistantButton className={s.ctaLimeLarge} preset={{ intent: 'demo' }}>
                Book a free trial <ArrowUpRight size={20} aria-hidden="true" />
              </AssistantButton>
              <Link className={s.ctaGhostLarge} href="/demo">
                Explore the app
              </Link>
            </div>
          </section>
        </main>
        <footer className={s.footer}>
          <GeezLogo tone="light" size="sm" variant="flags" />
          <p>
            Mobility first. Strength for life. {studioInfo.area}.
            <br />
            <a href={phoneLink()}>{studioInfo.phone}</a> ·{' '}
            <a href={mailLink('Geez Squad enquiry')}>{studioInfo.email}</a>
          </p>
          <nav aria-label="Footer">
            <a href={instagram} target="_blank" rel="noopener noreferrer">
              Instagram
            </a>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/login">Member login</Link>
          </nav>
          <small>© {now.getFullYear()} Geez Squad</small>
        </footer>
        <SiteTracker path="/" />
        <MotionGovernor />
      </AssistantProvider>
    </MomentProvider>
  );
}
