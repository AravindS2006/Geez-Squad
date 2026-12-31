import { describe, expect, it } from 'vitest';
import {
  formatActiveKcal,
  formatSleepMinutes,
  formatSteps,
  healthTrend,
} from '../src/lib/health-trend';

describe('healthTrend', () => {
  it('builds seven consecutive calendar days ending on the latest recorded day', () => {
    const trend = healthTrend([
      { date: '2026-12-29', steps: 8200, sleepMinutes: 450 },
      { date: '2026-12-31', steps: 0, sleepMinutes: null, activeKcal: 450 },
    ]);
    expect(trend.start).toBe('2026-12-25');
    expect(trend.end).toBe('2026-12-31');
    expect(trend.points.map((point) => point.date)).toEqual([
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
    ]);
    expect(trend.points.at(-1)).toMatchObject({
      steps: 0,
      sleepMinutes: null,
      activeKcal: 450,
    });
    expect(trend.points.at(-3)).toMatchObject({
      steps: 8200,
      sleepMinutes: 450,
      activeKcal: null,
    });
    expect(trend.points.at(-2)).toMatchObject({
      steps: null,
      sleepMinutes: null,
      activeKcal: null,
    });
  });

  it('keeps missing values distinct from recorded zero', () => {
    const trend = healthTrend(
      [{ date: '2026-01-05', steps: 0, sleepMinutes: 0, activeKcal: 0 }],
      '2026-01-05',
    );
    expect(trend.points.at(-1)).toEqual({
      date: '2026-01-05',
      steps: 0,
      sleepMinutes: 0,
      activeKcal: 0,
    });
    expect(trend.points.at(-2)).toEqual({
      date: '2026-01-04',
      steps: null,
      sleepMinutes: null,
      activeKcal: null,
    });
  });

  it('does not add multiple sources together for the same day', () => {
    const trend = healthTrend(
      [
        { date: '2026-12-31', source: 'Health Connect', steps: 6000, sleepMinutes: 420 },
        {
          date: '2026-12-31',
          source: 'Apple Health',
          steps: 10000,
          sleepMinutes: null,
          activeKcal: 500,
        },
      ],
      '2026-12-31',
    );
    expect(trend.points.at(-1)).toEqual({
      date: '2026-12-31',
      steps: 10000,
      sleepMinutes: 420,
      activeKcal: 500,
    });
  });

  it('ignores rows outside the window, invalid dates and anchors on an explicit end', () => {
    const trend = healthTrend(
      [
        { date: '2026-03-02', steps: 100 },
        { date: '2026-02-24', steps: 200 },
        { date: '2026-02-23', steps: 300 },
        { date: '2026-02-30', steps: 400 },
        { date: 'not-a-date', steps: 500 },
      ],
      '2026-03-02',
    );
    expect(trend.start).toBe('2026-02-24');
    expect(trend.end).toBe('2026-03-02');
    expect(trend.points[0]).toMatchObject({ date: '2026-02-24', steps: 200 });
    expect(trend.points.at(-1)).toMatchObject({ date: '2026-03-02', steps: 100 });
    expect(trend.points.reduce((sum, point) => sum + (point.steps ?? 0), 0)).toBe(300);
  });
});

describe('phone activity formatters', () => {
  it('shows missing values separately from zero', () => {
    expect(formatSteps(null)).toBe('—');
    expect(formatSteps(0)).toBe('0');
    expect(formatSteps(8200)).toBe('8,200');
    expect(formatSleepMinutes(null)).toBe('—');
    expect(formatSleepMinutes(0)).toBe('0h 0m');
    expect(formatSleepMinutes(450)).toBe('7h 30m');
    expect(formatActiveKcal(null)).toBe('—');
    expect(formatActiveKcal(0)).toBe('0');
    expect(formatActiveKcal(450)).toBe('450');
  });
});
