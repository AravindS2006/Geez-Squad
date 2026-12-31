import { describe, expect, it } from 'vitest';
import {
  buildShortcutSample,
  formatShortcutSample,
  localIsoDate,
  manualHealthFile,
  shortcutAuthHeader,
  shortcutEndpoint,
} from '../src/lib/apple-shortcut';
import { healthFile } from '../src/lib/health-import';

describe('apple shortcut helper', () => {
  it('builds a clean endpoint URL without secrets, queries or fragments', () => {
    expect(shortcutEndpoint('https://studio.example.com/')).toBe(
      'https://studio.example.com/api/health-sync',
    );
    expect(shortcutEndpoint('https://studio.example.com/app?view=dashboard#secret')).toBe(
      'https://studio.example.com/api/health-sync',
    );
    expect(() => shortcutEndpoint('ftp://studio.example.com')).toThrow();
  });

  it('formats bearer authorization header cleanly', () => {
    expect(shortcutAuthHeader('  abc123  ')).toBe('Bearer abc123');
  });

  it('formats local ISO date using local calendar components', () => {
    expect(localIsoDate(new Date(2026, 11, 5, 0, 15, 0))).toBe('2026-12-05');
  });

  it('produces a sample payload valid under the HealthFile schema', () => {
    const sample = buildShortcutSample('2026-12-31');
    expect(sample.source).toBe('Apple Health');
    expect(healthFile.parse(JSON.parse(formatShortcutSample('2026-12-31')))).toEqual(sample);
  });

  it('builds a manual HealthFile without inventing zeros for blank metrics', () => {
    const result = manualHealthFile({
      date: '2026-12-31',
      steps: '0',
      sleepHours: '',
      sleepMinutes: '',
      activeKcal: '',
    });
    expect(result.error).toBeUndefined();
    expect(result.file).toEqual({
      version: 1,
      source: 'Apple Health',
      days: [{ date: '2026-12-31', steps: 0 }],
    });
  });

  it('converts sleep hours and minutes and respects chosen source', () => {
    const result = manualHealthFile({
      date: '2026-12-30',
      source: 'Health Connect',
      steps: '7420',
      sleepHours: '7',
      sleepMinutes: '15',
      activeKcal: '310',
    });
    expect(result.file).toEqual({
      version: 1,
      source: 'Health Connect',
      days: [{ date: '2026-12-30', steps: 7420, sleepMinutes: 435, activeKcal: 310 }],
    });
  });

  it('rejects empty, invalid, negative or out-of-range manual entries', () => {
    expect(manualHealthFile({ date: '2026-12-31' }).error).toBeTruthy();
    expect(manualHealthFile({ date: '2026-02-30', steps: '100' }).error).toBeTruthy();
    expect(manualHealthFile({ date: '2026-12-31', steps: '-5' }).error).toBeTruthy();
    expect(manualHealthFile({ date: '2026-12-31', steps: '250001' }).error).toBeTruthy();
    expect(
      manualHealthFile({ date: '2026-12-31', sleepHours: '24', sleepMinutes: '1' }).error,
    ).toBeTruthy();
    expect(
      manualHealthFile({ date: '2026-12-31', sleepHours: '7', sleepMinutes: '60' }).error,
    ).toBeTruthy();
    expect(manualHealthFile({ date: '2026-12-31', activeKcal: '30001' }).error).toBeTruthy();
    expect(manualHealthFile({ date: '2026-12-31', steps: '12.5' }).error).toBeTruthy();
  });
});
