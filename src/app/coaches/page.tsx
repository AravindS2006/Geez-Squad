import type { Metadata } from 'next';
import { loadPublicShowcase } from '@/lib/showcase-server';
import { CoachShowcase } from '@/components/landing/coach-showcase';
import { SiteTracker } from '@/components/site-tracker';
import s from '@/components/landing/landing.module.css';
import { PublicPage } from '@/components/landing/public-page';

export const metadata: Metadata = {
  title: 'Coaches',
  description:
    'Every Geez Squad coach in one place: strength, mobility, transformation, conditioning and nutrition. Search by specialty and book a free trial with the coach you like.',
};

/** Public coach directory: the whole roster, searchable, with the same profile dialog. */
export default async function CoachesPage() {
  const now = new Date();
  const showcase = await loadPublicShowcase(now);
  return (
    <PublicPage home="/#coaches">
      <main id="main" className={s.directoryPage + ' ' + s.home}>
        <div className={s.sectionHeadRow}>
          <h1 className={s.display}>
            Meet the <em>squad</em>
          </h1>
          <p>
            Strength, mobility, transformation, conditioning and nutrition coaches, all trained in
            the Geez method. Open a profile and book a free trial with the coach you like.
          </p>
        </div>
        <CoachShowcase coaches={showcase.coaches} directory />
      </main>
      <SiteTracker path="/coaches" />
    </PublicPage>
  );
}
