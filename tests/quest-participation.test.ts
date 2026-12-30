import { describe, expect, it } from 'vitest';
import {
  QUEST_DAILY_POINTS,
  QUEST_STREAK_BONUS,
  buildQuestReferralUrl,
  buildQuestReminderCalendar,
  buildQuestShareText,
  buildQuestShareUrl,
  buildQuestWhatsAppShareUrl,
  computeQuestScore,
  emptyQuestProgress,
  hasQuestProgressActivity,
  isDayInQuestMonth,
  isExpiredQuestLink,
  mergeQuestProgress,
  parseStoredQuestState,
  questMonthWindow,
  questProgressSyncSchema,
  questStorageKey,
  resolveQuestSource,
  serializeQuestState,
  setQuestLevel,
  studioDayKey,
  toggleQuestDay,
  toggleQuestDrill,
} from '@/lib/quest-participation';

describe('quest month window & link parameters', () => {
  it('uses IST calendar dates across UTC midnight boundaries', () => {
    // 2026-12-31T19:00:00Z is 2027-01-01T00:30:00+05:30 in Chennai.
    const rollover = new Date('2026-12-31T19:00:00.000Z');
    const win = questMonthWindow(rollover);
    expect(studioDayKey(rollover)).toBe('2027-01-01');
    expect(win.month).toBe('2027-01');
    expect(win.daysInMonth).toBe(31);
    expect(win.dayOfMonth).toBe(1);
    expect(win.daysLeft).toBe(31);
  });

  it('handles leap-year February and last-day countdown honestly', () => {
    const leapLastDay = new Date('2028-02-29T10:00:00.000Z');
    const win = questMonthWindow(leapLastDay);
    expect(win.month).toBe('2028-02');
    expect(win.daysInMonth).toBe(29);
    expect(win.daysLeft).toBe(1);
    expect(win.monthDays.at(-1)).toBe('2028-02-29');
    expect(isDayInQuestMonth('2028-02-29', '2028-02')).toBe(true);
    expect(isDayInQuestMonth('2026-02-29', '2026-02')).toBe(false);
  });

  it('maps supported quest sources including referral attribution cleanly', () => {
    expect(resolveQuestSource('instagram')).toBe('Instagram');
    expect(resolveQuestSource(' INSTAGRAM ')).toBe('Instagram');
    expect(resolveQuestSource('referral')).toBe('Referral');
    expect(resolveQuestSource('Referral')).toBe('Referral');
    expect(resolveQuestSource('whatsapp')).toBe('Website');
    expect(resolveQuestSource(['referral', 'instagram'])).toBe('Website');
    expect(resolveQuestSource(undefined)).toBe('Website');
    expect(isExpiredQuestLink(undefined, '2026-12')).toBe(false);
    expect(isExpiredQuestLink('2026-12', '2026-12')).toBe(false);
    expect(isExpiredQuestLink('2001-01', '2026-12')).toBe(true);
    expect(isExpiredQuestLink(['2026-12', '2026-11'], '2026-12')).toBe(true);
  });
});

describe('quest scoring, repeat participation and storage', () => {
  const month = '2026-12';
  const today = '2026-12-10';
  const drills = ['Cat–cow', 'Cossack squat', 'Inchworm'];

  it('scores daily logs and 3-day runs monotonically without penalizing missed days', () => {
    let progress = emptyQuestProgress(month);
    expect(computeQuestScore(progress, month, today, 31)).toMatchObject({
      totalDays: 0,
      currentStreak: 0,
      bestStreak: 0,
      score: 0,
      daysToNextBonus: 3,
      loggedToday: false,
    });

    // Log 2 days ending yesterday (returning visitor shouldn't look reset before logging today).
    progress = toggleQuestDay(progress, '2026-12-08', month, today);
    progress = toggleQuestDay(progress, '2026-12-09', month, today);
    expect(computeQuestScore(progress, month, today, 31)).toMatchObject({
      totalDays: 2,
      currentStreak: 2,
      bonusesEarned: 0,
      score: 2 * QUEST_DAILY_POINTS,
      daysToNextBonus: 1,
      loggedToday: false,
    });

    // Logging today unlocks the first 3-day bonus.
    progress = toggleQuestDay(progress, today, month, today);
    expect(computeQuestScore(progress, month, today, 31)).toMatchObject({
      totalDays: 3,
      currentStreak: 3,
      bestStreak: 3,
      bonusesEarned: 1,
      score: 3 * QUEST_DAILY_POINTS + QUEST_STREAK_BONUS,
      daysToNextBonus: 3,
      loggedToday: true,
    });

    // Adding an earlier disconnected day never lowers score.
    const withEarlier = toggleQuestDay(progress, '2026-12-04', month, today);
    expect(computeQuestScore(withEarlier, month, today, 31).score).toBe(
      computeQuestScore(progress, month, today, 31).score + QUEST_DAILY_POINTS,
    );

    // Bridging two 2-day runs increases total score monotonically.
    let bridged = emptyQuestProgress(month);
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05']) {
      bridged = toggleQuestDay(bridged, day, month, today);
    }
    const beforeBridge = computeQuestScore(bridged, month, today, 31).score;
    bridged = toggleQuestDay(bridged, '2026-12-03', month, today);
    const afterBridge = computeQuestScore(bridged, month, today, 31);
    expect(afterBridge.bestStreak).toBe(5);
    expect(afterBridge.bonusesEarned).toBe(1);
    expect(afterBridge.score).toBe(beforeBridge + QUEST_DAILY_POINTS + QUEST_STREAK_BONUS);
  });

  it('rejects future dates, out-of-month dates and invalid drills', () => {
    let progress = emptyQuestProgress(month);
    progress = toggleQuestDay(progress, '2026-12-11', month, today);
    progress = toggleQuestDay(progress, '2026-11-30', month, today);
    progress = toggleQuestDrill(progress, 'Unknown drill', drills, today);
    expect(progress.checkedDays).toEqual([]);
    expect(progress.drillsDone).toEqual([]);

    progress = toggleQuestDrill(progress, 'Cat–cow', drills, today);
    expect(progress.drillsDone).toEqual(['Cat–cow']);
    progress = setQuestLevel(progress, 'advanced');
    expect(progress.level).toBe('advanced');

    // Rolling over to the next day clears yesterday's drill ticks while preserving logged days.
    progress = toggleQuestDay(progress, today, month, today);
    const nextDay = parseStoredQuestState(
      serializeQuestState(progress),
      month,
      drills,
      '2026-12-11',
    );
    expect(nextDay.checkedDays).toEqual([today]);
    expect(nextDay.drillsDone).toEqual([]);
    expect(nextDay.level).toBe('advanced');
  });

  it('recovers safely from corrupted, stale-month or tampered local storage', () => {
    expect(parseStoredQuestState('{broken', month, drills, today)).toEqual(
      emptyQuestProgress(month),
    );
    expect(
      parseStoredQuestState(
        JSON.stringify({ version: 1, month: '2026-11', checkedDays: ['2026-11-01'] }),
        month,
        drills,
        today,
      ),
    ).toEqual(emptyQuestProgress(month));
    const parsed = parseStoredQuestState(
      JSON.stringify({
        version: 1,
        month,
        level: 'super-secret',
        checkedDays: ['2026-12-02', '2026-12-02', '2026-12-25', '2026-11-01', 'bad'],
        drillsDay: today,
        drillsDone: ['Inchworm', 'Injected'],
      }),
      month,
      drills,
      today,
    );
    expect(parsed.level).toBe('beginner');
    expect(parsed.checkedDays).toEqual(['2026-12-02']);
    expect(parsed.drillsDone).toEqual(['Inchworm']);
    expect(questStorageKey(month, 'cmp_123', 'Stairs')).toBe('geez-quest:v1:2026-12:cmp-123');
  });

  it('merges anonymous local progress into signed-in state without losing remote pace or days', () => {
    const empty = emptyQuestProgress(month);
    expect(hasQuestProgressActivity(empty)).toBe(false);

    const remote = {
      version: 1 as const,
      month,
      level: 'intermediate' as const,
      checkedDays: ['2026-12-01', '2026-12-03'],
      drillsDay: today,
      drillsDone: ['Cat–cow'],
    };
    const local = {
      version: 1 as const,
      month,
      level: 'beginner' as const,
      checkedDays: ['2026-12-02', '2026-12-03', '2026-12-29'],
      drillsDay: today,
      drillsDone: ['Inchworm', 'Cat–cow', 'Injected'],
    };
    expect(hasQuestProgressActivity(local)).toBe(true);
    expect(mergeQuestProgress(remote, local, month, drills, today)).toEqual({
      version: 1,
      month,
      level: 'intermediate',
      checkedDays: ['2026-12-01', '2026-12-02', '2026-12-03'],
      drillsDay: today,
      drillsDone: ['Cat–cow', 'Inchworm'],
    });

    // When remote is empty, keep the visitor's chosen local pace.
    expect(
      mergeQuestProgress(null, { ...local, level: 'advanced' }, month, drills, today).level,
    ).toBe('advanced');

    // Validation schema refuses unexpected fields such as userId.
    expect(
      questProgressSyncSchema.safeParse({
        month,
        mode: 'merge',
        progress: local,
        userId: 'other-user',
      }).success,
    ).toBe(false);
  });
});

describe('privacy-safe sharing & tentative calendar reminders', () => {
  it('builds a clean invite URL and message with zero personal or sensitive parameters', () => {
    const dirtyOrigin =
      'https://geez.example/quests?name=Priya&phone=9999999999&userId=u_1&score=90&from=instagram&preview=1';
    const url = buildQuestShareUrl(dirtyOrigin, '2026-12');
    expect(url).toBe('https://geez.example/quests?month=2026-12');
    expect(buildQuestShareUrl('javascript:alert(1)', '2026-12')).toBe(
      'https://geez-squad.vercel.app/quests?month=2026-12',
    );
    expect(buildQuestReferralUrl(dirtyOrigin, '2026-12')).toBe(
      'https://geez.example/quests?month=2026-12&from=referral',
    );

    const text = buildQuestShareText({
      title: 'December Mobility Advent',
      month: '2026-12',
      dailyTarget: 'Today’s drill × 3 rounds',
      origin: dirtyOrigin,
      referral: true,
    });
    expect(text).toContain('December Mobility Advent');
    expect(text).toContain('https://geez.example/quests?month=2026-12&from=referral');
    expect(text).not.toContain('Priya');
    expect(text).not.toContain('9999999999');
    expect(text).not.toContain('u_1');
    expect(text).not.toContain('score');
    expect(text).not.toContain('instagram');
    expect(text).not.toContain('preview');

    const wa = buildQuestWhatsAppShareUrl(text);
    expect(wa.startsWith('https://wa.me/?text=')).toBe(true);
  });

  it('creates a tentative self-guided ICS reminder with stable ID and clean month-end boundary', () => {
    const ics = buildQuestReminderCalendar({
      title: 'Mobility, Strength; Flow',
      month: '2026-12',
      origin: 'https://geez.example',
      slot: 'morning',
      now: new Date('2026-12-10T05:00:00.000Z'),
    });
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('UID:quest-reminder-2026-12-mobility-strength-flow-morning@geezsquad');
    expect(ics).toContain('SUMMARY:Geez Squad quest: Mobility\\, Strength\\; Flow');
    expect(ics).toContain('RRULE:FREQ=DAILY;UNTIL=');
    expect(ics).toContain('STATUS:TENTATIVE');
    expect(ics).toContain('not a confirmed coaching appointment');

    // On the last day of the month, omit RRULE so the reminder does not spill into next month.
    const lastDayIcs = buildQuestReminderCalendar({
      title: 'Final Day Drill',
      month: '2026-12',
      origin: 'https://geez.example',
      slot: 'evening',
      now: new Date('2026-12-31T08:00:00.000Z'),
    });
    expect(lastDayIcs).not.toContain('RRULE:');
    expect(lastDayIcs).toContain('STATUS:TENTATIVE');
  });
});
