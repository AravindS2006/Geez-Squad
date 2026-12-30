import { describe, expect, it } from 'vitest';
import {
  isBot,
  isPageView,
  optedOut,
  sampleVisitorCounts,
  siteBeaconSchema,
  studioClock,
  studioDayBefore,
  visitorCounts,
} from '@/lib/site-analytics';
import { dailyVisitorKey } from '@/lib/site-visitor';

const now = new Date('2026-12-01T06:30:00Z'); // Tuesday 12:00 IST

describe('site visitors: collection', () => {
  it.each(['/', '/quests', '/explore', '/scan', '/coaches'])(
    'accepts a page-view beacon from %s',
    (path) => {
      const beacon = siteBeaconSchema.parse({ path, events: [{ kind: 'view' }] });
      expect(isPageView(beacon)).toBe(true);
    },
  );
  it("accepts an older tab's batch but keeps only the page and whether it was a view", () => {
    const beacon = siteBeaconSchema.parse({
      path: '/coaches',
      referrer: 'https://l.instagram.com/',
      utm: { source: 'instagram' },
      zone: 'Asia/Dubai',
      events: [{ kind: 'section', name: 'stories', value: 0 }],
    });
    expect(beacon).toEqual({ path: '/coaches', events: [{ kind: 'section' }] });
    expect(isPageView(beacon)).toBe(false);
  });
  it('rejects other pages and empty or oversized batches', () => {
    expect(() => siteBeaconSchema.parse({ path: '/app', events: [{ kind: 'view' }] })).toThrow();
    expect(() => siteBeaconSchema.parse({ path: '/', events: [] })).toThrow();
    expect(() =>
      siteBeaconSchema.parse({
        path: '/',
        events: Array.from({ length: 41 }, () => ({ kind: 'view' })),
      }),
    ).toThrow();
  });
  it('drops bots, headless browsers and visitors who opt out', () => {
    expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(isBot('Mozilla/5.0 (compatible; Google-InspectionTool/1.0)')).toBe(true);
    expect(isBot('Mozilla/5.0 HeadlessChrome/131.0')).toBe(true);
    expect(isBot('WhatsApp/2.23')).toBe(true);
    expect(isBot('')).toBe(true);
    expect(isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1')).toBe(
      false,
    );
    expect(optedOut(new Headers({ dnt: '1' }))).toBe(true);
    expect(optedOut(new Headers({ 'sec-gpc': '1' }))).toBe(true);
    expect(optedOut(new Headers())).toBe(false);
  });
  it('uses studio time for days', () => {
    expect(studioClock(new Date('2026-12-01T20:00:00Z'))).toEqual({
      day: '2026-12-02',
      hour: 1,
      weekday: 3,
    });
    expect(studioDayBefore(now, 0)).toBe('2026-12-01');
    expect(studioDayBefore(now, 29)).toBe('2026-11-02');
  });
  it('keys a visitor anonymously, per day and per studio', () => {
    const key = dailyVisitorKey('secret', '2026-12-01', 'studio', '203.0.113.7', 'Safari');
    expect(key).toHaveLength(22);
    expect(key).not.toContain('203');
    expect(dailyVisitorKey('secret', '2026-12-01', 'studio', '203.0.113.7', 'Safari')).toBe(key);
    expect(dailyVisitorKey('secret', '2026-12-02', 'studio', '203.0.113.7', 'Safari')).not.toBe(
      key,
    );
    expect(dailyVisitorKey('secret', '2026-12-01', 'other', '203.0.113.7', 'Safari')).not.toBe(key);
  });
});

describe('site visitors: counts', () => {
  it('counts a person once per day, however many pages they open', () => {
    const counts = visitorCounts(
      [
        { day: '2026-12-01', visitor: 'a' },
        { day: '2026-12-01', visitor: 'a' },
        { day: '2026-12-01', visitor: 'b' },
        { day: '2026-11-30', visitor: 'c' },
      ],
      now,
    );
    expect(counts).toEqual({
      today: '2026-12-01',
      visitorsToday: 2,
      visitors7: 3,
      visitors30: 3,
    });
  });
  it('puts each day in the right windows and ignores days outside them', () => {
    const counts = visitorCounts(
      [
        { day: '2026-11-25', visitor: 'seventh-day' },
        { day: '2026-11-24', visitor: 'eighth-day' },
        { day: '2026-11-02', visitor: 'thirtieth-day' },
        { day: '2026-11-01', visitor: 'too-old' },
        { day: '2026-12-02', visitor: 'future' },
      ],
      now,
    );
    expect(counts).toMatchObject({ visitorsToday: 0, visitors7: 1, visitors30: 3 });
  });
  it('starts at zero and has a fixed demo sample', () => {
    expect(visitorCounts([], now)).toMatchObject({
      visitorsToday: 0,
      visitors7: 0,
      visitors30: 0,
    });
    const sample = sampleVisitorCounts(now);
    expect(sample.visitorsToday).toBeLessThanOrEqual(sample.visitors7);
    expect(sample.visitors7).toBeLessThanOrEqual(sample.visitors30);
  });
});
