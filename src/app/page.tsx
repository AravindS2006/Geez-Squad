import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  ArrowDown,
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
import Image from 'next/image';
import { TrialButton, MobileMenu } from '@/components/landing/trial';
import c from '@/components/landing/campaign.module.css';
import { Barlow_Condensed } from 'next/font/google';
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
  SquadFilm,
  HeroReelWall,
  MemberStories,
  SquadLife,
  StarSessions,
} from '@/components/landing/video-showcase';
import { interleaveReels } from '@/lib/landing-videos';
import { SiteTracker } from '@/components/site-tracker';
import { MotionGovernor } from '@/components/landing/motion-governor';
import { ScanTeaser } from '@/components/landing/scan-teaser';
import s from '@/components/landing/landing.module.css';

const headline = Barlow_Condensed({
  weight: '800',
  style: ['normal', 'italic'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-squad',
});

function Wordmark() {
  return (
    <span className={c.wordmark}>
      <svg width="52" height="34" viewBox="0 0 56 34" fill="currentColor" aria-hidden>
        <g transform="translate(10 2) skewX(-16)">
          <path d="M0 8 8 0H24V7H10L7 10V23H17V18H12V12H24V30H0Z" />
          <path d="M27 7 34 0H47V7H34V12H47V23L40 30H27V23H40V18H27Z" />
        </g>
      </svg>
      Geez Squad
    </span>
  );
}
const OVERRIDES = new Set<string>([
  ...BRAND_EVENT_IDS,
  'dawn',
  'morning',
  'afternoon',
  'evening',
  'night',
]);

const navigation = (
  <>
    <a href="#programs">Programs</a>
    <a href="#coaches">Coaches</a>
    <a href="#stories">Results</a>
    <a href="#online">Online</a>
    <a href="#lab">Fitness Lab</a>
    <a href="#visit">Visit</a>
  </>
);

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
  const film =
    showcase.videos.squad.find((v) => v.id === 'squad-montage') ??
    showcase.videos.squad[0] ??
    heroReels[0];
  const theme = landingTheme((await cookies()).get(LANDING_THEME_COOKIE)?.value);
  return (
    <MomentProvider
      className={headline.variable + ' ' + c.site}
      initial={initial}
      override={override}
      initialTheme={theme}
    >
      <AssistantProvider>
        <a href="#main" className={s.skip}>
          Skip to content
        </a>
        <header className={c.header}>
          <Link href="/" className={c.brand} aria-label="Geez Squad home">
            <Wordmark />
          </Link>
          <nav aria-label="Main navigation" className={c.nav}>
            {navigation}
          </nav>
          <div className={c.tools}>
            <ThemeToggle />
            <Link className={c.login} href="/login">
              Member login
            </Link>
            <Link className={c.scan} href="/scan" aria-label="Free fitness check">
              <ScanLine aria-hidden size={18} />
              Fitness check
            </Link>
            <TrialButton compact>Free trial</TrialButton>
            <MobileMenu>
              {navigation}
              <a href="#about">About</a>
              <a href="#plans">Coaching plans</a>
            </MobileMenu>
          </div>
        </header>
        <main id="main" className={c.main + ' ' + s.home}>
          <section className={c.hero} aria-labelledby="hero-title">
            <div className={c.art}>
              <Image
                src="/images/squad-sprint.webp"
                alt=""
                fill
                sizes="100vw"
                loading="eager"
                fetchPriority="high"
                unoptimized
                className={c.photo}
              />
            </div>
            <div className={c.copy}>
              <p className={c.eyebrow}>
                Personal training <i aria-hidden /> Chennai &amp; online
              </p>
              <h1 id="hero-title">
                <span className="sr-only">Geez Squad </span>Stronger
                <br />
                <em>Together.</em>
              </h1>
              <p className={c.lead}>
                Train one-on-one in our Chennai studio or live online. Your coach builds each
                session around your goals.
              </p>
              <div className={c.actions}>
                <TrialButton>Start a free trial</TrialButton>
                {film && <SquadFilm video={film} />}
              </div>
            </div>
            <div className={c.base}>
              <dl className={c.figures}>
                <div>
                  <dt>Years coaching</dt>
                  <dd>{studioInfo.yearsOfExcellence}</dd>
                </div>
                <div>
                  <dt>Personal training</dt>
                  <dd>1:1</dd>
                </div>
                <div>
                  <dt>Countries online</dt>
                  <dd>{COUNTRIES.length}</dd>
                </div>
              </dl>
              <a href="#programs" className={c.discover}>
                Explore programs <ArrowDown size={17} aria-hidden />
              </a>
            </div>
          </section>
          <section
            className={s.section + ' ' + c.collection}
            id="programs"
            aria-labelledby="programs-title"
          >
            <div className={s.sectionHeadRow}>
              <h2 id="programs-title" className={s.display}>
                Find your <em>program.</em>
              </h2>
              <p>Six ways to train. Choose a focus and ask a coach about your first session.</p>
            </div>
            <ol className={c.programs}>
              {programs.map((program, index) => (
                <li key={program.id} className={c.program} data-program={program.id}>
                  <div className={c.programImage} aria-hidden="true" />
                  <div className={c.programMeta}>
                    <span>
                      {String(index + 1).padStart(2, '0')} / {program.tag}
                    </span>
                    <AssistantButton
                      className={c.programLink}
                      preset={{ intent: 'demo', program: program.name }}
                      ariaLabel={'Explore ' + program.name}
                    >
                      <ArrowUpRight size={22} aria-hidden />
                    </AssistantButton>
                  </div>
                  <h3>{program.name}</h3>
                  <p>{program.text}</p>
                </li>
              ))}
            </ol>
          </section>
          <section className={s.section} id="coaches" aria-labelledby="coaches-title">
            <div className={s.sectionHeadRow}>
              <h2 id="coaches-title" className={s.display}>
                Meet your <em>coaches</em>
              </h2>
              <p>
                Get to know the people who will guide your training, from your first session to your
                next personal best.
              </p>
            </div>
            <CoachShowcase coaches={showcase.coaches} />
          </section>

          <section id="inside" className={c.inside}>
            <div>
              <span className={c.eyebrow}>Inside Geez Squad</span>
              <h2>
                See us <em>in action.</em>
              </h2>
              <p>Watch a session, meet the people on the floor and get a feel for training here.</p>
              <TrialButton>Try a session</TrialButton>
            </div>
            <HeroReelWall videos={heroReels} />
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
                  A coach <em>in your corner</em>
                </h2>
                <p>
                  Bring a goal, even if it’s just feeling comfortable in a gym. Your coach starts by
                  watching how you move, then builds a session around what you can do today.
                </p>
                <p>
                  As you progress, the same coach can adjust the weights, pace and exercises with
                  you, in Chennai or on a live call.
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
                moves, then load it with a coach beside you, with time to practise each movement
                before adding weight.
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

          <section className={s.sectionLight} id="studio" aria-labelledby="studio-title">
            <div className={s.studioGrid}>
              <div>
                <span className={s.kickerDark}>In the studio</span>
                <h2 id="studio-title" className={s.displayDark}>
                  On the <em>studio floor</em>
                </h2>
                <p>
                  Your coach checks your mobility, guides each set and records your progress. You
                  can leave your phone in your bag.
                </p>
                <TrialButton>Request a studio visit</TrialButton>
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

          <section className={s.finalCta + ' ' + c.finish} aria-labelledby="cta-title">
            <span className={c.eyebrow}>Your first session is free</span>
            <h2 id="cta-title" className={s.display}>
              Join the <em>squad.</em>
            </h2>
            <p>Tell us your goal. We’ll call to set up a session in Chennai or online.</p>
            <div className={c.finalActions}>
              <TrialButton>Book a free trial</TrialButton>
              <AssistantButton className={s.ctaGhostLarge} preset={{ intent: 'demo' }}>
                Plan a trial with Ask Geez <ArrowUpRight size={20} aria-hidden="true" />
              </AssistantButton>
              <Link className={s.ctaGhostLarge} href="/demo">
                Explore the app
              </Link>
            </div>
          </section>
        </main>
        <footer className={s.footer + ' ' + c.footer}>
          <Wordmark />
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
