import Link from 'next/link';
import Image from 'next/image';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  ArrowUpRight,
  CalendarCheck,
  ClipboardList,
  Flame,
  HeartHandshake,
  MapPin,
  MessageCircle,
  Mail,
  Clock3,
  Sparkles,
  Trophy,
  Users,
  Video,
  Activity,
  Footprints,
  Dumbbell,
  Salad,
} from 'lucide-react';
import { auth } from '@/lib/auth';
import { brandMoment, STUDIO_TIME_ZONE, BRAND_EVENT_IDS } from '@/lib/brand-moments';
import { studioInfo } from '@/lib/landing-content';
import { MomentProvider, AdaptiveMark, MomentRibbon } from '@/components/landing/moment';
import { HeroOrbits } from '@/components/landing/hero-orbits';
import { MovementExplorer } from '@/components/landing/movement-explorer';
import { CoachShowcase } from '@/components/landing/coach-showcase';
import { ChallengeBoard } from '@/components/landing/challenge-board';
import { InstagramGlyph, WhatsAppGlyph } from '@/components/landing/social-icons';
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
  'Duck walk',
  'Bear crawl',
  'Deep squat',
  'Kettlebell swing',
  'Animal flow',
  'Push-up',
  'Crab walk',
  'Hip hinge',
  'Battle ropes',
  'Cossack squat',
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
  if (session) redirect('/app');
  const params = await searchParams;
  const requested = typeof params.moment === 'string' ? params.moment : null;
  const override = requested && OVERRIDES.has(requested) ? requested : null;
  const now = new Date();
  const initial = brandMoment(now, STUDIO_TIME_ZONE, override);
  const whatsapp = studioInfo.whatsapp
    ? `https://wa.me/${studioInfo.whatsapp}?text=${encodeURIComponent('Hi Geez Squad! I would like to start training.')}`
    : null;
  const instagram = `https://www.instagram.com/${studioInfo.instagram}/`;
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(studioInfo.mapsQuery)}`;
  const word = 'GEEZ';
  const word2 = 'SQUAD';
  return (
    <MomentProvider initial={initial} override={override}>
      <a href="#main" className={s.skip}>
        Skip to content
      </a>
      <header className={s.header}>
        <Link href="/" className={s.brand} aria-label="Geez Squad home">
          <AdaptiveMark size={42} />
          <span>Geez Squad</span>
        </Link>
        <nav aria-label="Main navigation" className={s.nav}>
          <a href="#method">Method</a>
          <a href="#coaching">1-on-1 online</a>
          <a href="#coaches">Coaches</a>
          <a href="#challenges">Challenges</a>
          <a href="#community">Community</a>
          <a href="#visit">Visit</a>
        </nav>
        <div className={s.headerActions}>
          <Link className={s.loginLink} href="/login">
            Member login
          </Link>
          <Link className={s.ctaPrimary} href="/login">
            Start training
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </div>
      </header>
      <main id="main">
        <section className={s.hero} aria-labelledby="hero-title">
          <div className={s.heroGlow} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <MomentRibbon />
          <HeroOrbits />
          <h1 id="hero-title" className={s.wordmark} aria-label="Geez Squad">
            <span className={s.wordSolid} aria-hidden="true">
              {word.split('').map((letter, i) => (
                <span
                  key={`g${i}`}
                  className={s.letter}
                  style={{ '--i': i } as React.CSSProperties}
                >
                  {letter}
                </span>
              ))}
            </span>
            <span className={s.wordOutline} aria-hidden="true">
              {word2.split('').map((letter, i) => (
                <span
                  key={`s${i}`}
                  className={s.letter}
                  style={{ '--i': i + word.length } as React.CSSProperties}
                >
                  {letter}
                </span>
              ))}
            </span>
            <svg
              className={s.swoosh}
              viewBox="0 0 600 40"
              aria-hidden="true"
              preserveAspectRatio="none"
            >
              <path d="M8 30C140 6 360 2 592 22" />
            </svg>
          </h1>
          <p className={s.tagline}>
            Mobility first. <em>Strength for life.</em>
          </p>
          <p className={s.heroLead}>
            Duck walks, animal flow and real strength training, coached one-on-one in{' '}
            {studioInfo.area} and live online. Every session ends with a detailed report, and every
            week brings a plan built around you.
          </p>
          <div className={s.heroActions}>
            {whatsapp ? (
              <a
                className={s.ctaPrimaryLarge}
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
              >
                <WhatsAppGlyph size={20} /> Book a free assessment
              </a>
            ) : (
              <Link className={s.ctaPrimaryLarge} href="/login">
                Start your journey <ArrowUpRight size={20} aria-hidden="true" />
              </Link>
            )}
            <a className={s.ctaGhost} href="#method">
              See how we move
            </a>
          </div>
          <ul className={s.proof} aria-label="What you get">
            <li>
              <Video size={16} aria-hidden="true" /> 1-on-1 live coaching
            </li>
            <li>
              <Users size={16} aria-hidden="true" /> Max 5 per session
            </li>
            <li>
              <ClipboardList size={16} aria-hidden="true" /> Report after every session
            </li>
            <li>
              <CalendarCheck size={16} aria-hidden="true" /> Weekly progress plan
            </li>
          </ul>
        </section>

        <div className={s.marquee} aria-hidden="true">
          <div className={s.marqueeTrack}>
            {[...MARQUEE, ...MARQUEE].map((item, i) => (
              <span key={`${item}-${i}`}>
                {item}
                <i>✳</i>
              </span>
            ))}
          </div>
        </div>

        <section className={s.section} id="method" aria-labelledby="method-title">
          <div className={s.sectionHead}>
            <span className={s.eyebrow}>The Geez method</span>
            <h2 id="method-title">
              Move well. <em>Then move heavy.</em>
            </h2>
            <p>
              Most gyms start with weights. We start with how you move. Ground-based mobility opens
              your hips, ankles and shoulders, then strength work builds on a body that is ready for
              it.
            </p>
          </div>
          <div className={s.pillars}>
            {[
              {
                n: '01',
                icon: Footprints,
                title: 'Mobility',
                text: 'Duck walks, bear crawls, deep squats and hip flows. The Geez Squad signature.',
                tag: 'Every session starts here',
              },
              {
                n: '02',
                icon: Dumbbell,
                title: 'Strength',
                text: 'Squat, hinge, push, pull and carry, progressed week by week with a coach watching.',
                tag: 'Build real-life strength',
              },
              {
                n: '03',
                icon: Salad,
                title: 'Fuel & recover',
                text: 'Practical South Indian nutrition, hydration and sleep habits tracked alongside training.',
                tag: 'Results that stick',
              },
            ].map((pillar) => (
              <article key={pillar.n} className={s.pillar}>
                <div className={s.pillarTop}>
                  <span>{pillar.n}</span>
                  <pillar.icon size={30} strokeWidth={1.6} aria-hidden="true" />
                </div>
                <h3>{pillar.title}</h3>
                <p>{pillar.text}</p>
                <small>{pillar.tag}</small>
              </article>
            ))}
          </div>
          <MovementExplorer />
        </section>

        <section className={s.sectionInk} id="coaching" aria-labelledby="coaching-title">
          <div className={s.coachingGrid}>
            <div className={s.coachingCopy}>
              <span className={s.eyebrowLime}>1-on-1 online coaching</span>
              <h2 id="coaching-title">
                Just you, your coach, <em>and a plan.</em>
              </h2>
              <p>
                Live video sessions built for one. Small squads never go beyond five people, so your
                coach sees every rep, and counts it even when your form is still a work in progress.
              </p>
              <ol className={s.steps}>
                {[
                  ['Book', 'Pick a 1-on-1 slot or a small squad of up to five.'],
                  ['Train live', 'A normal video call with your coach. No gadgets, no fuss.'],
                  [
                    'Get your report',
                    'Performance, calories, form, weak spots, by email or WhatsApp.',
                  ],
                  [
                    'Fix and progress',
                    'Corrective workouts for your weak spots and a weekly progress report.',
                  ],
                ].map(([title, text], i) => (
                  <li key={title}>
                    <span>{i + 1}</span>
                    <div>
                      <strong>{title}</strong>
                      <p>{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div
              className={s.deviceScene}
              aria-label="Illustration of a live 1-on-1 session and its report"
            >
              <div className={s.laptop}>
                <div className={s.laptopScreen}>
                  <div className={s.callMain}>
                    <span className={s.callName}>Coach · live</span>
                    <svg viewBox="0 0 200 140" aria-hidden="true" className={s.callFigure}>
                      <circle cx="100" cy="40" r="16" />
                      <path d="M60 140c2-40 18-66 40-66s38 26 40 66z" />
                    </svg>
                    <span className={s.callLive}>● LIVE</span>
                  </div>
                  <div className={s.callSelf}>
                    <svg viewBox="0 0 200 140" aria-hidden="true" className={s.callFigure}>
                      <circle cx="100" cy="44" r="18" />
                      <path d="M56 140c2-38 20-62 44-62s42 24 44 62z" />
                    </svg>
                    <span>You</span>
                  </div>
                  <div className={s.callDock}>
                    <span />
                    <span />
                    <span className={s.callEnd} />
                  </div>
                </div>
                <div className={s.laptopBase} />
              </div>
              <article className={s.reportCard}>
                <header>
                  <span className={s.reportBadge}>
                    <Sparkles size={14} aria-hidden="true" /> Session report
                  </span>
                  <small>Illustration</small>
                </header>
                <div className={s.reportStats}>
                  <div>
                    <Flame size={16} aria-hidden="true" />
                    <b>312</b>
                    <span>kcal est.</span>
                  </div>
                  <div>
                    <Activity size={16} aria-hidden="true" />
                    <b>78%</b>
                    <span>form</span>
                  </div>
                  <div>
                    <Trophy size={16} aria-hidden="true" />
                    <b>+14</b>
                    <span>reps vs last</span>
                  </div>
                </div>
                <div className={s.reportBar}>
                  <span>Squat depth</span>
                  <i style={{ width: '62%' }} />
                </div>
                <div className={s.reportBar}>
                  <span>Push-up control</span>
                  <i style={{ width: '84%' }} />
                </div>
                <p className={s.reportFix}>
                  <b>Fix next:</b> duck-walk ladder + ankle rocks for depth
                </p>
                <div className={s.reportShare}>
                  <span>
                    <Mail size={14} aria-hidden="true" /> Email
                  </span>
                  <span>
                    <WhatsAppGlyph size={14} /> WhatsApp
                  </span>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className={s.section} id="coaches" aria-labelledby="coaches-title">
          <div className={s.sectionHead}>
            <span className={s.eyebrow}>Meet the squad leaders</span>
            <h2 id="coaches-title">
              Coaches who <em>move with you.</em>
            </h2>
            <p>Real people, real expertise, and a plan that changes as you do.</p>
          </div>
          <CoachShowcase />
        </section>

        <section className={s.sectionTint} id="challenges" aria-labelledby="challenges-title">
          <div className={s.sectionHead}>
            <span className={s.eyebrow}>This month at Geez Squad</span>
            <h2 id="challenges-title">
              Challenges, streaks <em>and legends.</em>
            </h2>
            <p>
              A new challenge every month, a leaderboard inside the app, and a wall of fame for the
              people who show up.
            </p>
          </div>
          <ChallengeBoard initialNow={now.toISOString()} />
        </section>

        <section className={s.section} id="community" aria-labelledby="community-title">
          <div className={s.communityGrid}>
            <div className={s.sectionHeadLeft}>
              <span className={s.eyebrow}>The Geez community</span>
              <h2 id="community-title">
                A squad that <em>shows up.</em>
              </h2>
              <p>
                Share your wins, cheer each other on, join monthly challenges and message your coach
                directly. All inside your Geez Squad app.
              </p>
              <ul className={s.featureList}>
                {[
                  { icon: Sparkles, title: 'Wins feed', text: 'Post PRs, progress and questions.' },
                  {
                    icon: HeartHandshake,
                    title: 'Kudos',
                    text: 'React with 🔥 💪 👏 and comment.',
                  },
                  {
                    icon: Trophy,
                    title: 'Challenges',
                    text: 'Monthly goals with live leaderboards.',
                  },
                  {
                    icon: MessageCircle,
                    title: 'Coach chat',
                    text: 'Private messages with your coach.',
                  },
                ].map((f) => (
                  <li key={f.title}>
                    <span>
                      <f.icon size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <strong>{f.title}</strong>
                      <p>{f.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div className={s.feed} aria-label="Illustration of the community feed">
              {[
                {
                  who: 'SR',
                  name: 'Squad member',
                  kind: 'Win',
                  text: 'Finally did 10 duck-walk lengths without stopping! 🦆',
                  kudos: 48,
                },
                {
                  who: 'CO',
                  name: 'Coach',
                  kind: 'Challenge',
                  text: 'Day 12 of the Mobility Advent: Cossack squats × 3 rounds. Who’s in?',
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

        <section className={s.sectionInk} id="visit" aria-labelledby="visit-title">
          <div className={s.visitGrid}>
            <div className={s.visitPhoto}>
              <Image
                src="/images/studio-hero.png"
                alt="Members training together at the Geez Squad studio"
                fill
                sizes="(max-width: 760px) 92vw, 46vw"
              />
            </div>
            <div className={s.visitCopy}>
              <span className={s.eyebrowLime}>Visit the studio</span>
              <h2 id="visit-title">
                Find us in <em>{studioInfo.area}.</em>
              </h2>
              <ul className={s.visitFacts}>
                <li>
                  <MapPin size={18} aria-hidden="true" /> {studioInfo.area}
                </li>
                <li>
                  <Clock3 size={18} aria-hidden="true" /> {studioInfo.hours}
                </li>
                <li>
                  <Video size={18} aria-hidden="true" /> Online 1-on-1 coaching, anywhere
                </li>
              </ul>
              <div className={s.visitActions}>
                <a className={s.ctaLime} href={maps} target="_blank" rel="noopener noreferrer">
                  <MapPin size={18} aria-hidden="true" /> Open in Maps
                </a>
                <a
                  className={s.ctaGhostLight}
                  href={instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <InstagramGlyph /> @{studioInfo.instagram}
                </a>
                {whatsapp && (
                  <a
                    className={s.ctaGhostLight}
                    href={whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <WhatsAppGlyph /> WhatsApp us
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className={s.finalCta} aria-labelledby="cta-title">
          <AdaptiveMark size={72} />
          <h2 id="cta-title">
            Your squad is <em>waiting.</em>
          </h2>
          <p>Come as you are. Move a little better every week.</p>
          <div className={s.heroActions}>
            <Link className={s.ctaPrimaryLarge} href="/login">
              Join Geez Squad <ArrowUpRight size={20} aria-hidden="true" />
            </Link>
            <Link className={s.ctaGhost} href="/demo">
              Explore the app
            </Link>
          </div>
        </section>
      </main>
      <footer className={s.footer}>
        <Link href="/" className={s.brand} aria-label="Geez Squad home">
          <AdaptiveMark size={34} />
          <span>Geez Squad</span>
        </Link>
        <p>Mobility first. Strength for life. {studioInfo.area}.</p>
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
    </MomentProvider>
  );
}
