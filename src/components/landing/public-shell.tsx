import Link from 'next/link';
import { cookies } from 'next/headers';
import { SiteTracker } from '@/components/site-tracker';
import { brandMoment, STUDIO_TIME_ZONE } from '@/lib/brand-moments';
import { LANDING_THEME_COOKIE, landingTheme } from '@/lib/landing-theme';
import { studioInfo } from '@/lib/landing-content';
import { phoneLink } from '@/lib/contact';
import { MomentProvider } from './moment';
import { MotionGovernor } from './motion-governor';
import { PublicHeader } from './public-header';
import base from './landing.module.css';
import s from './front.module.css';

export async function PublicShell({
  children,
  path,
  now,
  override = null,
}: {
  children: React.ReactNode;
  path: '/' | '/quests' | '/companion';
  now: Date;
  override?: string | null;
}) {
  const theme = landingTheme((await cookies()).get(LANDING_THEME_COOKIE)?.value);
  return (
    <MomentProvider
      initial={brandMoment(now, STUDIO_TIME_ZONE, override)}
      override={override}
      initialTheme={theme}
    >
      <a href="#main" className={base.skip}>
        Skip to content
      </a>
      <PublicHeader />
      <div className={s.frame}>
        <main id="main">{children}</main>
        <footer className={s.footer}>
          <nav aria-label="Explore">
            <Link href="/explore#programs">Programs</Link>
            <Link href="/explore#plans">Plans</Link>
            <Link href="/coaches">Our coaches</Link>
            <Link href="/explore?view=stories">Member stories</Link>
            <Link href="/explore?view=lab">Fitness Lab</Link>
            <Link href="/scan">Free fitness check</Link>
            <Link href="/companion">Phone companion</Link>
          </nav>
          <nav aria-label="Contact and policies">
            <Link href="/explore#visit">Visit the studio</Link>
            <a href={phoneLink()}>{studioInfo.phone}</a>
            <a href={`https://www.instagram.com/${studioInfo.instagram}/`}>Instagram</a>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </nav>
        </footer>
      </div>
      {path !== '/companion' && <SiteTracker path={path} />}
      <MotionGovernor />
    </MomentProvider>
  );
}
