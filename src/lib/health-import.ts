import { z } from 'zod';

const day = z
  .strictObject({
    date: z.iso.date(),
    steps: z.int().min(0).max(250000).optional(),
    sleepMinutes: z.int().min(0).max(1440).optional(),
    activeKcal: z.int().min(0).max(30000).optional(),
  })
  .refine(
    (d) => d.steps !== undefined || d.sleepMinutes !== undefined || d.activeKcal !== undefined,
  );
export const healthFile = z
  .strictObject({
    version: z.literal(1),
    source: z.enum(['Health Connect', 'Apple Health']),
    days: z.array(day).min(1).max(31),
  })
  .refine((f) => new Set(f.days.map((d) => d.date)).size === f.days.length);
export type HealthFile = z.infer<typeof healthFile>;
export const healthChange = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('connect') }),
  z.strictObject({ action: z.literal('shortcut') }),
  z.strictObject({ action: z.literal('disconnect') }),
  z.strictObject({ action: z.literal('import'), file: healthFile }),
  z.strictObject({
    action: z.literal('share'),
    coachId: z.string().min(1).max(100),
    ids: z.array(z.string().max(100)).min(1).max(31),
  }),
  z.strictObject({ action: z.literal('revoke') }),
  z.strictObject({ action: z.literal('delete') }),
]);
export type HealthChange = z.infer<typeof healthChange>;
