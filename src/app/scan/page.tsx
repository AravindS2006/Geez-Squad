import type { Metadata } from 'next';
import { BodyScan } from '@/components/body-scan/body-scan';
import { SiteTracker } from '@/components/site-tracker';
import { PublicPage } from '@/components/landing/public-page';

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
  return (
    <PublicPage home="/#scan">
      <main id="main">
        <BodyScan />
      </main>
      <SiteTracker path="/scan" />
    </PublicPage>
  );
}
