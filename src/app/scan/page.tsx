import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { ArrowLeft } from 'lucide-react';
import { brandMoment, STUDIO_TIME_ZONE } from '@/lib/brand-moments';
import { LANDING_THEME_COOKIE, landingTheme } from '@/lib/landing-theme';
import { MomentProvider, ThemeToggle } from '@/components/landing/moment';
import { AssistantButton, AssistantProvider } from '@/components/assistant/assistant';
import { BodyScan } from '@/components/body-scan/body-scan';
import { SiteTracker } from '@/components/site-tracker';
import { GeezLogo } from '@/components/geez-logo';
import s from '@/components/landing/landing.module.css';

export const metadata: Metadata = {
  title: 'Free fitness check',
  description:
    'A guided four-minute fitness check with just your camera: posture, mobility, balance and strength, scored on your device, with what to fix first and how.',
};

/**
 * Public Geez Body Scan. Open to every visitor and member, signed in or not: the scan runs in
 * the browser and nothing is stored on the server.
 */
export default async function ScanPage() {
  const theme = landingTheme((await cookies()).get(LANDING_THEME_COOKIE)?.value);
  return (
    <MomentProvider
      initial={brandMoment(new Date(), STUDIO_TIME_ZONE, null)}
      override={null}
      initialTheme={theme}
    >
      <AssistantProvider>
        <a href="#main" className={s.skip}>
          Skip to content
        </a>
        <header className={s.header}>
          <Link href="/" className={s.brand} aria-label="Geez Squad home">
            <GeezLogo tone="light" size="md" label="" variant="flags" />
          </Link>
          <div className={s.headerActions}>
            <ThemeToggle />
            <Link className={s.loginLink} href="/#scan">
              <ArrowLeft size={16} aria-hidden="true" /> Home
            </Link>
            <AssistantButton className={s.ctaSmall} preset={{ intent: 'demo' }}>
              Free trial
            </AssistantButton>
          </div>
        </header>
        <main id="main">
          <BodyScan />
        </main>
        <SiteTracker path="/scan" />
      </AssistantProvider>
    </MomentProvider>
  );
}
