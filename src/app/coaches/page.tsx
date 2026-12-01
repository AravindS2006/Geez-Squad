import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { ArrowLeft } from 'lucide-react';
import { brandMoment, STUDIO_TIME_ZONE } from '@/lib/brand-moments';
import { LANDING_THEME_COOKIE, landingTheme } from '@/lib/landing-theme';
import { loadPublicShowcase } from '@/lib/showcase-server';
import { MomentProvider, ThemeToggle } from '@/components/landing/moment';
import { CoachShowcase } from '@/components/landing/coach-showcase';
import { AssistantButton, AssistantProvider } from '@/components/assistant/assistant';
import { SiteTracker } from '@/components/site-tracker';
import { GeezLogo } from '@/components/geez-logo';
import s from '@/components/landing/landing.module.css';

export const metadata: Metadata = {
  title: 'Coaches',
  description:
    'Every Geez Squad coach in one place: strength, mobility, transformation, conditioning and nutrition. Search by specialty and book a free trial with the coach you like.',
};

/** Public coach directory: the whole roster, searchable, with the same profile dialog. */
export default async function CoachesPage() {
  const now = new Date();
  const showcase = await loadPublicShowcase(now);
  const theme = landingTheme((await cookies()).get(LANDING_THEME_COOKIE)?.value);
  return (
    <MomentProvider
      initial={brandMoment(now, STUDIO_TIME_ZONE, null)}
      override={null}
      initialTheme={theme}
    >
      <AssistantProvider>
        <a href="#main" className={s.skip}>
          Skip to content
        </a>
        <header className={s.header}>
          <Link href="/" className={s.brand} aria-label="Geez Squad home">
            <GeezLogo tone="light" size="md" animated label="" />
          </Link>
          <div className={s.headerActions}>
            <ThemeToggle />
            <Link className={s.loginLink} href="/#coaches">
              <ArrowLeft size={16} aria-hidden="true" /> Home
            </Link>
            <AssistantButton className={s.ctaSmall} preset={{ intent: 'demo' }}>
              Free trial
            </AssistantButton>
          </div>
        </header>
        <main id="main" className={s.directoryPage}>
          <div className={s.sectionHeadRow}>
            <h1 className={s.display}>Meet the squad</h1>
            <p>
              Strength, mobility, transformation, conditioning and nutrition coaches, all trained in
              the Geez method. Open a profile and book a free trial with the coach you like.
            </p>
          </div>
          <CoachShowcase coaches={showcase.coaches} directory />
        </main>
        <SiteTracker path="/coaches" />
      </AssistantProvider>
    </MomentProvider>
  );
}
