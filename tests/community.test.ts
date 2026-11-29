import { describe, expect, it } from 'vitest';
import { communityCommandSchema, leaderboard, messageSendSchema, timeAgo } from '@/lib/community';
import { sessionReportEmail, weeklyReportEmail } from '@/lib/report-email';
import { buildSessionReport, buildWeeklyReport } from '@/lib/session-report';
import { sampleSessionSets, sampleWeekSets } from '@/lib/demo-reports';

describe('community schemas', () => {
  it('accepts valid posts and rejects empty or oversized text', () => {
    expect(communityCommandSchema.parse({ action: 'post', kind: 'win', text: ' PR! ' })).toEqual({
      action: 'post',
      kind: 'win',
      text: 'PR!',
    });
    expect(() =>
      communityCommandSchema.parse({ action: 'post', kind: 'win', text: '  ' }),
    ).toThrow();
    expect(() =>
      communityCommandSchema.parse({ action: 'post', kind: 'win', text: 'x'.repeat(1001) }),
    ).toThrow();
    expect(() =>
      communityCommandSchema.parse({ action: 'react', postId: 'p', emoji: 'heart' }),
    ).toThrow();
  });
  it('requires a challenge to end on or after its start and bounds logged amounts', () => {
    const base = {
      action: 'createChallenge',
      title: 'Duck walk ladder',
      unit: 'lengths',
      goal: 30,
      startsOn: '2026-12-01',
    };
    expect(communityCommandSchema.safeParse({ ...base, endsOn: '2026-12-31' }).success).toBe(true);
    expect(communityCommandSchema.safeParse({ ...base, endsOn: '2026-11-30' }).success).toBe(false);
    expect(
      communityCommandSchema.safeParse({ action: 'logChallenge', challengeId: 'c', amount: 0 })
        .success,
    ).toBe(false);
    expect(messageSendSchema.safeParse({ recipientId: 'u', text: 'x'.repeat(2001) }).success).toBe(
      false,
    );
  });
});

describe('leaderboard and time labels', () => {
  it('ranks by total and breaks ties by who reached it first', () => {
    const names = new Map([
      ['a', 'Ava'],
      ['b', 'Ben'],
    ]);
    const board = leaderboard(
      [
        { userId: 'b', amount: 5, createdAt: '2026-11-01T10:00:00Z' },
        { userId: 'a', amount: 3, createdAt: '2026-11-01T09:00:00Z' },
        { userId: 'a', amount: 2, createdAt: '2026-11-01T09:30:00Z' },
        { userId: 'c', amount: 1, createdAt: '2026-11-01T11:00:00Z' },
      ],
      names,
    );
    expect(board.map((r) => [r.name, r.total])).toEqual([
      ['Ava', 5],
      ['Ben', 5],
      ['Squad member', 1],
    ]);
  });
  it('formats relative times', () => {
    const now = Date.parse('2026-11-29T12:00:00Z');
    expect(timeAgo('2026-11-29T11:59:50Z', now)).toBe('just now');
    expect(timeAgo('2026-11-29T11:30:00Z', now)).toBe('30m');
    expect(timeAgo('2026-11-29T07:00:00Z', now)).toBe('5h');
    expect(timeAgo('2026-11-27T12:00:00Z', now)).toBe('2d');
  });
});

describe('report emails', () => {
  const report = buildSessionReport({
    title: '1-on-1 <script>',
    coachName: 'Coach & Co',
    trainee: { id: 'u', name: 'Priya "PR" S' },
    sets: sampleSessionSets({ id: 'c', startsAt: '2026-11-28T06:00:00Z' }, 1),
  });
  it('escapes user text and has exactly one link, into the app', () => {
    const email = sessionReportEmail(report, {
      appUrl: 'https://geez-squad.vercel.app',
      note: 'Great <b>work</b>',
    });
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('Great &lt;b&gt;work&lt;/b&gt;');
    expect(email.html.match(/<a /g)).toHaveLength(1);
    expect(email.html).toContain('href="https://geez-squad.vercel.app/app?view=weekly"');
    expect(email.subject).toMatch(/session report: \d+\/100$/);
    expect(email.text).toContain('Coach note: Great <b>work</b>');
  });
  it('renders the weekly report with its corrective plan', () => {
    const weekly = buildWeeklyReport({
      trainee: { id: 'u', name: 'Priya' },
      sets: sampleWeekSets(2, Date.parse('2026-11-29T12:00:00Z')),
      now: new Date('2026-11-29T12:00:00Z'),
      timeZone: 'Asia/Kolkata',
    });
    expect(weekly.thisWeek.sessions).toBe(3);
    expect(weekly.weaknesses.length).toBeGreaterThan(0);
    const email = weeklyReportEmail(weekly, { appUrl: 'https://example.test' });
    expect(email.html).toContain(weekly.corrective.title);
    expect(email.html.match(/<a /g)).toHaveLength(1);
  });
});
