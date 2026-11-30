import { describe, expect, it } from 'vitest';
import { findProgram, FINDER_QUESTIONS } from '@/lib/program-finder';
import { plans, programs } from '@/lib/landing-content';

describe('program finder', () => {
  it('always recommends a real program and plan', () => {
    const [goals, levels, places] = FINDER_QUESTIONS.map((q) => q.options.map((o) => o.id));
    for (const goal of goals)
      for (const level of levels)
        for (const place of places) {
          const result = findProgram({ goal, level, place } as Parameters<typeof findProgram>[0]);
          expect(programs.map((p) => p.id)).toContain(result.program);
          expect(plans.map((p) => p.id)).toContain(result.plan);
        }
  });
  it('matches goals to programs and places to plans', () => {
    expect(findProgram({ goal: 'mobility', level: 'beginner', place: 'online' })).toMatchObject({
      program: 'mobility',
      plan: 'online',
      focus: 'Mobility',
    });
    expect(findProgram({ goal: 'fat-loss', level: 'beginner', place: 'studio' }).program).toBe(
      'personal',
    );
    expect(findProgram({ goal: 'fat-loss', level: 'advanced', place: 'hybrid' })).toMatchObject({
      program: 'hiit',
      plan: 'hybrid',
      weekly: '5 sessions a week, studio + online',
    });
  });
});
