import { describe, expect, it } from 'vitest';
import { outcomes, type Visit } from '@/lib/feedback';
import { sentiment } from '@/lib/feedback-insights';
describe('feedback signals', () => {
  it('counts distinct attendance days, excludes absences and handles empty samples', () => {
    const base: Visit = {
      clientId: 'a',
      coachId: 'b',
      attended: true,
      date: '2026-12-02',
      id: '1',
      coach: 'Coach',
      title: 'Class',
    };
    expect(outcomes([])).toEqual({ attendance: null, retention: null });
    expect(
      outcomes([
        base,
        { ...base, id: '2' },
        { ...base, id: '3', date: '2026-12-03' },
        { ...base, id: '4', clientId: 'c' },
        { ...base, id: '5', clientId: 'd', attended: false },
      ]),
    ).toEqual({ attendance: 0.8, retention: 0.5 });
  });
  it('treats automated sentiment as uncertain when evidence is missing', () => {
    expect(sentiment('Friendly and supportive')).toBe('Positive');
    expect(sentiment('Not good')).toBe('Negative');
    expect(sentiment('Wednesday morning')).toBe('Unclear');
    expect(sentiment('')).toBe('');
  });
});
