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
export const trialSchema = z
  .object({
    name: z.string().trim().min(2).max(100).regex(/\p{L}/u),
    code: z.string().max(4),
    phone: z.string().trim().max(24),
    place: z.enum(['Chennai studio', 'Live online']),
    goal: z.enum(goals),
    consent: z.literal(true),
  })
  .strict();
