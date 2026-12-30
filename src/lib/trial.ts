import { z } from 'zod';
import { DIAL_CODES, normalizePhone } from './assistant-flow';
import { validMobile } from './mobile';

export const goals = [
  'Build strength',
  'Improve mobility',
  'Weight management',
  'Sports performance',
  'Help me decide',
] as const;
export function trialPhone(code: string, phone: string) {
  const digits = phone.trim().replace(/[ ()-]/g, '');
  if (!DIAL_CODES.some((d) => d.code === code) || !/^\d{6,12}$/.test(digits)) return null;
  if (code === '+91') return validMobile(digits) ? digits : null;
  return normalizePhone(code, digits);
}
export const questGoals = [
  'Climb stairs',
  'Carry groceries',
  'Get back to sport',
  'Fit training into my week',
  'Help me decide',
] as const;
const questSchema = z.strictObject({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  id: z.string().min(1).max(100).optional(),
  title: z.string().min(1).max(80),
  source: z.enum(['Website', 'Instagram', 'Referral']),
});
export type Quest = z.infer<typeof questSchema>;
const contactSchema = z
  .object({
    name: z.string().trim().min(2).max(100).regex(/\p{L}/u),
    code: z.string().max(4),
    phone: z.string().trim().max(24),
    place: z.enum(['Chennai studio', 'Live online']),
    consent: z.literal(true),
  })
  .strict();
export const trialSchema = z.union([
  contactSchema.extend({ goal: z.enum(goals) }),
  contactSchema.extend({ quest: questSchema, goal: z.enum(questGoals) }),
]);
