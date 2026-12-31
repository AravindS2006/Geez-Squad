import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ArrowUpRight, ArrowRight } from 'lucide-react';
import { auth } from '@/lib/auth';
import { BRAND_EVENT_IDS } from '@/lib/brand-moments';
import { loadPublicShowcase } from '@/lib/showcase-server';
import { studioInfo } from '@/lib/landing-content';
import { phoneLink } from '@/lib/contact';
import { PublicShell } from '@/components/landing/public-shell';
import { LegacySections } from '@/components/landing/legacy-sections';
import { TrialButton } from '@/components/landing/trial';
import { HeroReelWall, MemberStories, StarSessions } from '@/components/landing/video-showcase';
import { interleaveReels } from '@/lib/landing-videos';
import s from '@/components/landing/home.module.css';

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

  const { celebrities, videos, testimonials, challenge } = await loadPublicShowcase(now);
  const reels = interleaveReels([videos.story, videos.squad, videos.star], 12);

  return (
    <PublicShell path="/" now={now} override={override}>
      <LegacySections />
      <section className={s.hero} aria-labelledby="home-title">
        <div className={s.copy}>
          <p className={s.label}>Saligramam, Chennai &nbsp; / &nbsp; Live online</p>
          <h1 id="home-title">
            <span className="sr-only">Geez Squad. </span>Strength,<em>made personal.</em>
          </h1>
          <p className={s.lead}>
            One-to-one coaching for strength and mobility, on the studio floor or live from home.
          </p>
          <div className={s.actions}>
            <TrialButton className={s.trial}>
              Request a free trial <ArrowUpRight size={18} aria-hidden />
            </TrialButton>
            <Link href="/quests">
              Try a free quest <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        </div>
        <div className={s.wall}>
          <HeroReelWall videos={reels} />
        </div>
      </section>
      <nav className={s.shortcuts} aria-label="Direct shortcuts">
        <Link href="/explore?view=stories">
          Member Stories <ArrowUpRight aria-hidden />
        </Link>
        <Link href="/scan">
          Fitness Check <ArrowUpRight aria-hidden />
        </Link>
        <Link href="/explore?view=lab">
          Fitness Lab <ArrowUpRight aria-hidden />
        </Link>
      </nav>
      <section className={s.sessions} aria-labelledby="stars-title">
        <StarSessions
          videos={videos.star}
          celebrities={celebrities}
          intro={{
            title: 'On the studio floor',
            description:
              'Take a closer look at how our coaches guide each movement, one rep at a time.',
          }}
        />
      </section>
      <section className={s.stories} aria-labelledby="voices">
        <p className={s.label}>Member testimonials</p>
        <h2 id="voices">
          In their <em>words.</em>
        </h2>
        <MemberStories videos={videos.story} />
        {testimonials.slice(0, 2).map((item) => (
          <figure className={s.quote} key={item.id}>
            <blockquote>“{item.quote}”</blockquote>
            <figcaption>{[item.name, item.detail].filter(Boolean).join(' · ')}</figcaption>
          </figure>
        ))}
        <Link href="/explore?view=stories">
          All member stories <ArrowRight aria-hidden size={17} />
        </Link>
      </section>
      <section className={s.visit} aria-labelledby="visit-title">
        <div>
          <p className={s.label}>Your first session</p>
          <h2 id="visit-title">
            Train <em>with us.</em>
          </h2>
          <p>Tell us your goal and when you’re free. The studio confirms your time.</p>
          <TrialButton className={s.trial}>
            Book a trial <ArrowUpRight size={18} aria-hidden />
          </TrialButton>
        </div>
        <div className={s.links}>
          <Link href="/coaches">
            Meet the coaches <ArrowUpRight aria-hidden />
          </Link>
          <Link href="/explore">
            Explore coaching plans <ArrowUpRight aria-hidden />
          </Link>
          <Link href="/quests">
            This month’s quest · {challenge.title} <ArrowUpRight aria-hidden />
          </Link>
          <p>Quest coaching requests are pending until confirmed.</p>
          <Link href="/explore#visit">
            {studioInfo.area} <ArrowUpRight aria-hidden />
          </Link>
          <p>{studioInfo.hours}</p>
          <a href={phoneLink()}>{studioInfo.phone}</a>
        </div>
      </section>
    </PublicShell>
  );
}
