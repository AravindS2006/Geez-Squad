import { describe, it, expect } from 'vitest';
import { trialSchema } from '@/lib/trial';

describe('free quest intake', () => {
  const quest = { month: '2026-12', title: 'Take the stairs', source: 'Instagram' };
  const request = {
    name: 'Test Visitor',
    phone: '8362941750',
    code: '+91',
    place: 'Live online',
    goal: 'Climb stairs',
    consent: true,
    quest,
  };
  it('keeps trial and quest choices separate and accepts referral attribution', () => {
    expect(trialSchema.safeParse(request).success).toBe(true);
    expect(
      trialSchema.safeParse({ ...request, quest: { ...quest, source: 'Referral' } }).success,
    ).toBe(true);
    expect(
      trialSchema.safeParse({ ...request, quest: { ...quest, source: 'Website' } }).success,
    ).toBe(true);
    expect(trialSchema.safeParse({ ...request, goal: 'Build strength' }).success).toBe(false);
    expect(trialSchema.safeParse({ ...request, quest: undefined }).success).toBe(false);
  });
  it('refuses extra fields and missing consent', () => {
    for (const extra of [
      { consent: false },
      { studioId: 'other' },
      { quest: { ...quest, stage: 'won' } },
      { quest: { ...quest, month: '2026-13' } },
      { quest: { ...quest, source: 'Walk-in' } },
      { quest: { ...quest, source: 'Other' } },
    ])
      expect(trialSchema.safeParse({ ...request, ...extra }).success).toBe(false);
  });
});
