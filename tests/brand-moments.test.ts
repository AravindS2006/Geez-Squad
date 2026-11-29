import { describe, expect, it } from 'vitest';
import {
  brandMoment,
  dayPart,
  eventOn,
  untilMonthEnd,
  zonedParts,
  STUDIO_TIME_ZONE,
} from '@/lib/brand-moments';

describe('brand moments', () => {
  it('maps hours to day parts', () => {
    expect(dayPart(5)).toBe('dawn');
    expect(dayPart(9)).toBe('morning');
    expect(dayPart(13)).toBe('afternoon');
    expect(dayPart(18)).toBe('evening');
    expect(dayPart(22)).toBe('night');
    expect(dayPart(2)).toBe('night');
  });

  it('reads the local day in the given zone', () => {
    // 20:00 UTC on 31 Dec is already 1 Jan 01:30 in India.
    const at = new Date('2026-12-31T20:00:00Z');
    expect(zonedParts(at, STUDIO_TIME_ZONE)).toMatchObject({ year: 2027, month: 1, day: 1 });
    expect(brandMoment(at, STUDIO_TIME_ZONE).event?.id).toBe('new-year');
    expect(brandMoment(at, 'America/New_York').event?.id).toBe('new-years-eve');
  });

  it('falls back to the studio zone for an unknown zone', () => {
    expect(zonedParts(new Date('2026-06-01T00:00:00Z'), 'Not/AZone').zone).toBe(STUDIO_TIME_ZONE);
  });

  it('finds fixed and movable festivals with their windows', () => {
    expect(eventOn(2026, 8, 15)?.id).toBe('independence-day');
    expect(eventOn(2026, 11, 6)?.id).toBe('diwali');
    expect(eventOn(2026, 11, 9)?.id).toBe('diwali');
    expect(eventOn(2026, 11, 10)).toBeNull();
    expect(eventOn(2027, 1, 13)?.id).toBe('pongal');
    expect(eventOn(2026, 11, 29)).toBeNull();
  });

  it('applies a valid preview override and ignores unknown ones', () => {
    const at = new Date('2026-11-29T06:00:00Z');
    expect(brandMoment(at, STUDIO_TIME_ZONE, 'diwali').event?.id).toBe('diwali');
    expect(brandMoment(at, STUDIO_TIME_ZONE, 'dawn')).toMatchObject({
      dayPart: 'dawn',
      event: null,
    });
    expect(brandMoment(at, STUDIO_TIME_ZONE, 'bogus').dayPart).toBe('morning');
  });

  it('counts the days left in the local month', () => {
    expect(untilMonthEnd(new Date('2026-11-29T06:00:00Z'), STUDIO_TIME_ZONE)).toMatchObject({
      daysLeft: 1,
      lastDay: 30,
      month: 11,
    });
    expect(untilMonthEnd(new Date('2028-02-10T06:00:00Z'), STUDIO_TIME_ZONE).lastDay).toBe(29);
  });
});
