import type { ReactNode } from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { ArrowLeft } from 'lucide-react';
import { brandMoment, STUDIO_TIME_ZONE } from '@/lib/brand-moments';
import { LANDING_THEME_COOKIE, landingTheme } from '@/lib/landing-theme';
import { AssistantProvider } from '@/components/assistant/assistant';
import { MomentProvider, ThemeToggle } from './moment';
import { TrialButton } from './trial';
import { headline, Wordmark } from './wordmark';
import c from './campaign.module.css';
import s from './landing.module.css';

export async function PublicPage({ children, home = '/' }: { children: ReactNode; home?: string }) {
  const theme = landingTheme((await cookies()).get(LANDING_THEME_COOKIE)?.value);
  return (
    <MomentProvider
      className={headline.variable + ' ' + c.site}
      initial={brandMoment(new Date(), STUDIO_TIME_ZONE, null)}
      override={null}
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
          <nav className={c.nav} aria-label="Main navigation">
            <Link href="/#programs">Programs</Link>
            <Link href="/coaches">Coaches</Link>
            <Link href="/#lab">Fitness Lab</Link>
            <Link href="/scan">Fitness check</Link>
          </nav>
          <div className={c.routeTools}>
            <ThemeToggle />
            <Link className={c.scan} href={home}>
              <ArrowLeft size={16} aria-hidden />
              Home
            </Link>
            <TrialButton compact>Free trial</TrialButton>
          </div>
        </header>
        {children}
      </AssistantProvider>
    </MomentProvider>
  );
}
