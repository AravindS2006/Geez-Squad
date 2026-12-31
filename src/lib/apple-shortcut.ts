import { healthFile, type HealthFile } from './health-import';

export const SHORTCUT_SYNC_PATH = '/api/health-sync';
export const SHORTCUT_SYNC_DAYS = 90;
export const SHORTCUT_SOURCE = 'Apple Health' as const;

export type ManualDayInput = {
  date: string;
  source?: HealthFile['source'];
  steps?: string;
  sleepHours?: string;
  sleepMinutes?: string;
  activeKcal?: string;
};

/** Local calendar YYYY-MM-DD (avoids UTC drift on IST and other offsets). */
export function localIsoDate(now = new Date()) {
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Upload endpoint URL for Apple Shortcuts. Never contains a secret, query or fragment. */
export function shortcutEndpoint(origin: string) {
  const clean = origin.trim();
  const parsed = new URL(clean);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    throw new Error('Use an HTTP or HTTPS studio URL.');
  return `${parsed.origin}${SHORTCUT_SYNC_PATH}`;
}

/** Authorization header value for the upload-only credential. */
export function shortcutAuthHeader(token: string) {
  return `Bearer ${token.trim()}`;
}

/** Example HealthFile payload for Apple Shortcuts (valid against healthFile schema). */
export function buildShortcutSample(date: string): HealthFile {
  return healthFile.parse({
    version: 1,
    source: SHORTCUT_SOURCE,
    days: [{ date, steps: 6500, sleepMinutes: 420, activeKcal: 280 }],
  });
}

export function formatShortcutSample(date: string) {
  return JSON.stringify(buildShortcutSample(date), null, 2);
}

function parseWholeNumber(raw: string | undefined, label: string, max: number) {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return { value: undefined };
  if (!/^\d+$/.test(trimmed)) return { error: `Enter a whole number for ${label}.` };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 0 || value > max)
    return { error: `${label} must be between 0 and ${max.toLocaleString('en-IN')}.` };
  return { value };
}

/** Converts manual single-day inputs into a validated HealthFile without inventing zeros. */
export function manualHealthFile(input: ManualDayInput): { file?: HealthFile; error?: string } {
  const source = input.source ?? SHORTCUT_SOURCE;
  const steps = parseWholeNumber(input.steps, 'steps', 250000);
  if (steps.error) return { error: steps.error };
  const activeKcal = parseWholeNumber(input.activeKcal, 'active kcal', 30000);
  if (activeKcal.error) return { error: activeKcal.error };

  const hoursText = input.sleepHours?.trim() ?? '';
  const minsText = input.sleepMinutes?.trim() ?? '';
  let sleepMinutes: number | undefined;
  if (hoursText || minsText) {
    const hours = parseWholeNumber(hoursText || '0', 'sleep hours', 24);
    if (hours.error) return { error: hours.error };
    const mins = parseWholeNumber(minsText || '0', 'sleep minutes', hoursText ? 59 : 1440);
    if (mins.error) return { error: mins.error };
    sleepMinutes = hours.value! * 60 + mins.value!;
    if (sleepMinutes > 1440) return { error: 'Sleep must be 24 hours (1,440 minutes) or less.' };
  }

  if (steps.value === undefined && sleepMinutes === undefined && activeKcal.value === undefined)
    return { error: 'Enter at least one value: steps, sleep, or active kcal.' };

  const day = {
    date: input.date.trim(),
    ...(steps.value !== undefined ? { steps: steps.value } : {}),
    ...(sleepMinutes !== undefined ? { sleepMinutes } : {}),
    ...(activeKcal.value !== undefined ? { activeKcal: activeKcal.value } : {}),
  };
  const parsed = healthFile.safeParse({ version: 1, source, days: [day] });
  if (!parsed.success) return { error: 'Check the date and values and try again.' };
  return { file: parsed.data };
}
