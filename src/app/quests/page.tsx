import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { PublicShell } from '@/components/landing/public-shell';
import { QuestExperience } from '@/components/quest-experience';
import { auth, emailPolicy } from '@/lib/auth';
import { db } from '@/lib/db';
import { loadPublicShowcase } from '@/lib/showcase-server';
import { studioGallery } from '@/lib/landing-content';
import {
  isExpiredQuestLink,
  parseQuestProgressRecord,
  questMonthWindow,
  resolveQuestSource,
  studioDayKey,
  type QuestProgress,
} from '@/lib/quest-participation';
import { siteOrigin } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Free coached quest',
  description:
    'Try a monthly challenge at your pace or with a Geez Squad coach in Chennai or online. No account or payment needed.',
  openGraph: {
    type: 'website',
    title: 'Free coached monthly quest · Geez Squad',
    description:
      'Follow simple daily rules, track progress privately on your device, invite a friend without exposing personal details, or request a free coached intro.',
    url: '/quests',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Free coached monthly quest · Geez Squad',
    description:
      'Try this month’s free quest at your pace or request a free coached intro in Chennai or online.',
  },
};

async function loadSignedInQuestState(
  month: string,
  today: string,
  validDrills: readonly string[],
): Promise<{
  signedIn: boolean;
  progress: QuestProgress | null;
  updatedAt: string | null;
}> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { signedIn: false, progress: null, updatedAt: null };
    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, emailVerified: true },
    });
    if (!user || (emailPolicy.requireVerification && !user.emailVerified)) {
      return { signedIn: false, progress: null, updatedAt: null };
    }
    const row = await db.questProgress.findUnique({
      where: { userId_month: { userId: user.id, month } },
      select: { progress: true, updatedAt: true },
    });
    return {
      signedIn: true,
      progress: row ? parseQuestProgressRecord(row.progress, month, validDrills, today) : null,
      updatedAt: row ? row.updatedAt.toISOString() : null,
    };
  } catch {
    return { signedIn: false, progress: null, updatedAt: null };
  }
}

export default async function Quest({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const now = new Date();
  const windowInfo = questMonthWindow(now);
  const today = studioDayKey(now);
  const { challenge, nextChallenge } = await loadPublicShowcase(now);
  const expired = isExpiredQuestLink(params.month, windowInfo.month);
  const source = resolveQuestSource(params.from);
  const preview = params.preview === '1';
  const account = expired
    ? { signedIn: false, progress: null, updatedAt: null }
    : await loadSignedInQuestState(windowInfo.month, today, challenge.drills);
  const shot = studioGallery[1];
  return (
    <PublicShell path="/quests" now={now}>
      <QuestExperience
        challenge={challenge}
        nextChallenge={nextChallenge}
        month={windowInfo.month}
        monthLabel={windowInfo.label}
        today={today}
        daysInMonth={windowInfo.daysInMonth}
        daysLeft={windowInfo.daysLeft}
        monthDays={windowInfo.monthDays}
        source={source}
        expired={expired}
        preview={preview}
        initialOrigin={siteOrigin()}
        signedIn={account.signedIn}
        initialAccountProgress={account.progress}
        initialAccountUpdatedAt={account.updatedAt}
        photo={challenge.photo ?? shot.src}
        photoAlt={challenge.photo ? '' : shot.alt}
        photoFocus={challenge.photo ? 'center' : (shot.focus ?? '50% 28%')}
        photoUnoptimized={!!challenge.photo}
      />
    </PublicShell>
  );
}
