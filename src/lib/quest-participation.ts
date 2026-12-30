/**
 * Pure helpers for the public monthly quest experience: IST month windowing, local repeat
 * participation and monotonic scoring, cross-device sync validation/merge, privacy-safe
 * referral invite links, and tentative self-guided calendar reminders.
 * Zero database, React or personal contact dependencies.
 */
import { z } from 'zod';

export const QUEST_DAILY_POINTS = 10;
export const QUEST_STREAK_STEP = 3;
export const QUEST_STREAK_BONUS = 15;

export const QUEST_LEVELS = [
  {
    id: 'beginner',
    label: 'Starter',
    hint: 'About half the daily target or 1 round. Build comfort and steady form first.',
  },
  {
    id: 'intermediate',
    label: 'Steady',
    hint: 'Follow the full daily target at a calm, controlled pace.',
  },
  {
    id: 'advanced',
    label: 'Challenge',
    hint: 'Full target with slower tempo or one extra round only while form stays clean.',
  },
] as const;

export type QuestLevel = (typeof QUEST_LEVELS)[number]['id'];

export const QUEST_REMINDER_SLOTS = [
  { id: 'morning', label: 'Morning · 7:00 AM IST', hour: 7, minute: 0 },
  { id: 'evening', label: 'Evening · 6:30 PM IST', hour: 18, minute: 30 },
] as const;

export type QuestReminderSlot = (typeof QUEST_REMINDER_SLOTS)[number]['id'];

export type QuestProgress = {
  version: 1;
  month: string;
  level: QuestLevel;
  /** Unique, sorted IST dates (YYYY-MM-DD) within `month` logged by the visitor. */
  checkedDays: string[];
  /** IST date to which `drillsDone` applies. */
  drillsDay: string;
  /** Completed drill labels for `drillsDay`. */
  drillsDone: string[];
};

export type QuestScoreSummary = {
  totalDays: number;
  currentStreak: number;
  bestStreak: number;
  bonusesEarned: number;
  score: number;
  daysToNextBonus: number;
  completionPct: number;
  loggedToday: boolean;
};

export type QuestMonthWindow = {
  month: string;
  label: string;
  daysInMonth: number;
  dayOfMonth: number;
  daysLeft: number;
  /** All IST calendar dates (YYYY-MM-DD) in the current month, in order. */
  monthDays: string[];
};

export type QuestSource = 'Website' | 'Instagram' | 'Referral';

const IST_OFFSET_MINUTES = 330;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const LEVEL_IDS = new Set<QuestLevel>(QUEST_LEVELS.map((item) => item.id));
const MAX_DRILLS = 20;
const MAX_DRILL_LENGTH = 160;

export const questMonthSchema = z.string().regex(MONTH_PATTERN);
export const questDaySchema = z.string().regex(DAY_PATTERN);
export const questLevelSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export const questProgressSyncSchema = z.strictObject({
  month: questMonthSchema,
  mode: z.enum(['replace', 'merge']).default('replace'),
  progress: z.strictObject({
    version: z.literal(1).optional(),
    month: questMonthSchema.optional(),
    level: questLevelSchema,
    checkedDays: z.array(questDaySchema).max(31),
    drillsDay: z.union([z.literal(''), questDaySchema]),
    drillsDone: z.array(z.string().trim().min(1).max(MAX_DRILL_LENGTH)).max(MAX_DRILLS),
  }),
});
export type QuestProgressSyncInput = z.infer<typeof questProgressSyncSchema>;

function istParts(now: Date) {
  const ist = new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000);
  return {
    year: ist.getUTCFullYear(),
    monthIndex: ist.getUTCMonth(),
    day: ist.getUTCDate(),
  };
}

function pad2(value: number) {
  return String(value).padStart(2, '0');
}

function daysInCalendarMonth(year: number, monthIndex: number) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function isValidQuestMonth(value: string): boolean {
  return MONTH_PATTERN.test(value);
}

export function isValidQuestDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function isDayInQuestMonth(day: string, month: string): boolean {
  return isValidQuestMonth(month) && isValidQuestDay(day) && day.startsWith(`${month}-`);
}

/** IST calendar date (YYYY-MM-DD). */
export function studioDayKey(now: Date): string {
  const { year, monthIndex, day } = istParts(now);
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export function formatQuestMonth(month: string, locale = 'en-IN'): string {
  if (!isValidQuestMonth(month)) return month;
  const [year, value] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, value - 1, 15, 12)));
}

export function formatQuestDay(day: string, locale = 'en-IN'): string {
  if (!isValidQuestDay(day)) return day;
  const [year, month, date] = day.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(Date.UTC(year, month - 1, date, 12)));
}

/** Honest IST calendar window for the active month (no fabricated spots or scarcity). */
export function questMonthWindow(now: Date): QuestMonthWindow {
  const { year, monthIndex, day } = istParts(now);
  const month = `${year}-${pad2(monthIndex + 1)}`;
  const daysInMonth = daysInCalendarMonth(year, monthIndex);
  const monthDays = Array.from(
    { length: daysInMonth },
    (_, index) => `${month}-${pad2(index + 1)}`,
  );
  return {
    month,
    label: formatQuestMonth(month),
    daysInMonth,
    dayOfMonth: day,
    // Today counts, so the final day of the month reads "1 day left".
    daysLeft: Math.max(1, daysInMonth - day + 1),
    monthDays,
  };
}

/** Strictly matches supported trial intake sources (`Website` | `Instagram` | `Referral`). */
export function resolveQuestSource(from: string | string[] | undefined): QuestSource {
  if (typeof from !== 'string') return 'Website';
  const normalized = from.trim().toLowerCase();
  if (normalized === 'instagram') return 'Instagram';
  if (normalized === 'referral') return 'Referral';
  return 'Website';
}

export function isExpiredQuestLink(
  monthParam: string | string[] | undefined,
  currentMonth: string,
): boolean {
  return monthParam !== undefined && monthParam !== currentMonth;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'monthly'
  );
}

/** Per-month local storage key; stores progress locally only, never sent to the server. */
export function questStorageKey(month: string, challengeId?: string, title?: string): string {
  const ref = challengeId ? slugify(challengeId) : slugify(title ?? 'monthly');
  return `geez-quest:v1:${month}:${ref}`;
}

export function emptyQuestProgress(month: string): QuestProgress {
  return {
    version: 1,
    month,
    level: 'beginner',
    checkedDays: [],
    drillsDay: '',
    drillsDone: [],
  };
}

function sanitizeDays(input: unknown, month: string, today?: string): string[] {
  if (!Array.isArray(input)) return [];
  const unique = new Set<string>();
  for (const item of input) {
    if (typeof item !== 'string') continue;
    if (!isDayInQuestMonth(item, month)) continue;
    if (today && item > today) continue;
    unique.add(item);
  }
  return [...unique].sort();
}

function sanitizeDrills(input: unknown, validDrills: readonly string[] | null): string[] {
  if (!Array.isArray(input)) return [];
  if (validDrills !== null && !validDrills.length) return [];
  const allowed = validDrills === null ? null : new Set(validDrills);
  const unique = new Set<string>();
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim();
    if (!cleaned || cleaned.length > MAX_DRILL_LENGTH) continue;
    if (allowed && !allowed.has(cleaned)) continue;
    unique.add(cleaned);
    if (unique.size >= MAX_DRILLS) break;
  }
  return [...unique];
}

export function hasQuestProgressActivity(progress: QuestProgress): boolean {
  return (
    progress.checkedDays.length > 0 ||
    progress.drillsDone.length > 0 ||
    progress.level !== 'beginner'
  );
}

/**
 * Safely parses stored JSON or an already-parsed object into a sanitized `QuestProgress` v1.
 * Passing `validDrills = null` skips challenge-specific drill filtering (used server-side
 * where historical challenge definitions may not be loaded).
 */
export function parseQuestProgressRecord(
  input: unknown,
  month: string,
  validDrills: readonly string[] | null,
  today: string,
): QuestProgress {
  const fallback = emptyQuestProgress(month);
  if (!input || typeof input !== 'object') return fallback;
  const parsed = input as Record<string, unknown>;
  if (parsed.version !== 1 || parsed.month !== month) return fallback;
  const level =
    typeof parsed.level === 'string' && LEVEL_IDS.has(parsed.level as QuestLevel)
      ? (parsed.level as QuestLevel)
      : 'beginner';
  const drillsDay =
    typeof parsed.drillsDay === 'string' && parsed.drillsDay === today ? parsed.drillsDay : '';
  return {
    version: 1,
    month,
    level,
    checkedDays: sanitizeDays(parsed.checkedDays, month, today),
    drillsDay,
    drillsDone: drillsDay ? sanitizeDrills(parsed.drillsDone, validDrills) : [],
  };
}

/**
 * Deterministic, monotonic merge used when migrating anonymous local progress into a
 * signed-in account. Unions logged dates and today's drills, and preserves a non-default
 * remote pace choice so a fresh browser default never overwrites it.
 */
export function mergeQuestProgress(
  remote: QuestProgress | null,
  local: QuestProgress,
  month: string,
  validDrills: readonly string[] | null,
  today: string,
): QuestProgress {
  const safeRemote = remote
    ? parseQuestProgressRecord(remote, month, validDrills, today)
    : emptyQuestProgress(month);
  const safeLocal = parseQuestProgressRecord(local, month, validDrills, today);
  const checkedDays = [...new Set([...safeRemote.checkedDays, ...safeLocal.checkedDays])].sort();
  const remoteDrills = safeRemote.drillsDay === today ? safeRemote.drillsDone : [];
  const localDrills = safeLocal.drillsDay === today ? safeLocal.drillsDone : [];
  const drillsDone = [...new Set([...remoteDrills, ...localDrills])].slice(0, MAX_DRILLS);
  const hasTodayDrills = safeRemote.drillsDay === today || safeLocal.drillsDay === today;
  const level =
    safeRemote.level !== 'beginner'
      ? safeRemote.level
      : safeLocal.level !== 'beginner'
        ? safeLocal.level
        : 'beginner';
  return {
    version: 1,
    month,
    level,
    checkedDays,
    drillsDay: hasTodayDrills ? today : '',
    drillsDone: hasTodayDrills ? drillsDone : [],
  };
}

export function parseStoredQuestState(
  raw: string | null,
  month: string,
  validDrills: readonly string[],
  today: string,
): QuestProgress {
  const fallback = emptyQuestProgress(month);
  if (!raw) return fallback;
  try {
    return parseQuestProgressRecord(JSON.parse(raw), month, validDrills, today);
  } catch {
    return fallback;
  }
}

export function serializeQuestState(progress: QuestProgress): string {
  return JSON.stringify(progress);
}

/** Toggles an observed day in the active month; ignores invalid, out-of-month or future dates. */
export function toggleQuestDay(
  progress: QuestProgress,
  day: string,
  month: string,
  today: string,
): QuestProgress {
  if (!isDayInQuestMonth(day, month) || day > today) return progress;
  const set = new Set(sanitizeDays(progress.checkedDays, month, today));
  if (set.has(day)) set.delete(day);
  else set.add(day);
  return {
    ...progress,
    month,
    checkedDays: [...set].sort(),
  };
}

/** Toggles a drill for today, resetting stale drill checks when the calendar day rolls over. */
export function toggleQuestDrill(
  progress: QuestProgress,
  drill: string,
  validDrills: readonly string[],
  today: string,
): QuestProgress {
  if (!validDrills.includes(drill)) return progress;
  const current =
    progress.drillsDay === today ? sanitizeDrills(progress.drillsDone, validDrills) : [];
  const next = current.includes(drill)
    ? current.filter((item) => item !== drill)
    : [...current, drill];
  return {
    ...progress,
    drillsDay: today,
    drillsDone: next,
  };
}

export function setQuestLevel(progress: QuestProgress, level: QuestLevel): QuestProgress {
  if (!LEVEL_IDS.has(level) || progress.level === level) return progress;
  return { ...progress, level };
}

function dayNumber(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, date) / 86_400_000);
}

/**
 * Computes transparent, strictly monotonic quest scoring:
 * - 10 pts per unique day logged in this month
 * - +15 pts for every 3 consecutive days in any logged run
 * Because merging two runs of lengths a and b satisfies floor((a+b+1)/3) >= floor(a/3)+floor(b/3),
 * logging an additional day can never reduce total points.
 */
export function computeQuestScore(
  progress: QuestProgress,
  month: string,
  today: string,
  daysInMonth: number,
): QuestScoreSummary {
  const days = sanitizeDays(progress.checkedDays, month, today);
  const totalDays = days.length;
  const loggedToday = days.includes(today);

  let bestStreak = 0;
  let bonusesEarned = 0;
  let run = 0;
  let prevNum: number | null = null;
  for (const day of days) {
    const num = dayNumber(day);
    if (prevNum !== null && num === prevNum + 1) {
      run += 1;
    } else {
      if (run > 0) bonusesEarned += Math.floor(run / QUEST_STREAK_STEP);
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevNum = num;
  }
  if (run > 0) bonusesEarned += Math.floor(run / QUEST_STREAK_STEP);

  let currentStreak = 0;
  if (days.length > 0) {
    const todayNum = dayNumber(today);
    const daySet = new Set(days.map(dayNumber));
    // Count ending today, or ending yesterday so returning visitors aren't penalized before logging.
    let cursor = daySet.has(todayNum) ? todayNum : daySet.has(todayNum - 1) ? todayNum - 1 : -1;
    while (cursor >= 0 && daySet.has(cursor)) {
      currentStreak += 1;
      cursor -= 1;
    }
  }

  const score = totalDays * QUEST_DAILY_POINTS + bonusesEarned * QUEST_STREAK_BONUS;
  const remainder = currentStreak % QUEST_STREAK_STEP;
  const daysToNextBonus = QUEST_STREAK_STEP - remainder;
  const safeTotal = Math.max(1, daysInMonth);
  const completionPct = Math.min(100, Math.round((totalDays / safeTotal) * 100));

  return {
    totalDays,
    currentStreak,
    bestStreak,
    bonusesEarned,
    score,
    daysToNextBonus,
    completionPct,
    loggedToday,
  };
}

/**
 * Constructs a clean public invite URL containing ONLY the route and active month.
 * Strips all query parameters that could carry contact data, preview flags or attribution.
 */
export function buildQuestShareUrl(origin: string, month: string): string {
  let base: URL;
  try {
    base = new URL(origin);
    if (base.protocol !== 'http:' && base.protocol !== 'https:') {
      base = new URL('https://geez-squad.vercel.app');
    }
  } catch {
    base = new URL('https://geez-squad.vercel.app');
  }
  const url = new URL('/quests', base.origin);
  if (isValidQuestMonth(month)) url.searchParams.set('month', month);
  return url.toString();
}

/**
 * Constructs a sanitized referral invite URL containing ONLY the route, active month,
 * and anonymous channel tag `from=referral` for enquiry conversion attribution.
 * Strips all personal, attribution-spoofing or preview query parameters.
 */
export function buildQuestReferralUrl(origin: string, month: string): string {
  const url = new URL(buildQuestShareUrl(origin, month));
  url.searchParams.set('from', 'referral');
  return url.toString();
}

/**
 * Public-only invite message: contains quest title, month, optional daily target and clean URL.
 * Never includes visitor name, phone, email, selected pace, score, streak or health details.
 */
export function buildQuestShareText(input: {
  title: string;
  month: string;
  dailyTarget?: string;
  origin: string;
  referral?: boolean;
}): string {
  const url = input.referral
    ? buildQuestReferralUrl(input.origin, input.month)
    : buildQuestShareUrl(input.origin, input.month);
  const monthLabel = formatQuestMonth(input.month);
  const cleanTitle = input.title.trim().replace(/\s+/g, ' ');
  const cleanTarget = input.dailyTarget?.trim().replace(/\s+/g, ' ');
  return [
    `Try Geez Squad’s free ${monthLabel} quest: “${cleanTitle}”.`,
    cleanTarget ? `Daily target: ${cleanTarget}.` : null,
    `No account or payment needed: ${url}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Opens WhatsApp share composer so the visitor picks the recipient without exposing phone numbers. */
export function buildQuestWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

const icsText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/[,;]/g, (match) => `\\${match}`);

const icsDate = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

function istInstant(year: number, monthIndex: number, day: number, hour: number, minute: number) {
  return new Date(Date.UTC(year, monthIndex, day, hour, minute) - IST_OFFSET_MINUTES * 60_000);
}

/**
 * Generates an RFC 5545 calendar reminder for self-guided daily practice.
 * Explicitly tentative and distinct from a confirmed studio appointment.
 */
export function buildQuestReminderCalendar(input: {
  title: string;
  month: string;
  origin: string;
  slot: QuestReminderSlot;
  now: Date;
}): string {
  const slot =
    QUEST_REMINDER_SLOTS.find((item) => item.id === input.slot) ?? QUEST_REMINDER_SLOTS[0];
  const windowInfo = questMonthWindow(input.now);
  const activeMonth = isValidQuestMonth(input.month) ? input.month : windowInfo.month;
  const [year, monthNum] = activeMonth.split('-').map(Number);
  const monthIndex = monthNum - 1;
  const lastDay = daysInCalendarMonth(year, monthIndex);
  const shareUrl = buildQuestShareUrl(input.origin, activeMonth);

  const { year: nowYear, monthIndex: nowMonthIndex, day: nowDay } = istParts(input.now);
  const inSameMonth = nowYear === year && nowMonthIndex === monthIndex;
  let startDay = 1;
  if (inSameMonth) {
    const todaySlot = istInstant(year, monthIndex, nowDay, slot.hour, slot.minute);
    startDay = todaySlot.getTime() > input.now.getTime() ? nowDay : Math.min(lastDay, nowDay + 1);
  }
  const start = istInstant(year, monthIndex, startDay, slot.hour, slot.minute);
  const end = new Date(start.getTime() + 15 * 60_000);
  const until = istInstant(year, monthIndex, lastDay, 23, 59);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Geez Squad//Monthly Quest Reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:quest-reminder-${activeMonth}-${slugify(input.title)}-${slot.id}@geezsquad`,
    `DTSTAMP:${icsDate(input.now)}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    ...(startDay < lastDay ? [`RRULE:FREQ=DAILY;UNTIL=${icsDate(until)}`] : []),
    `SUMMARY:${icsText(`Geez Squad quest: ${input.title}`)}`,
    `DESCRIPTION:${icsText(
      `Self-guided practice reminder for the free monthly quest. This is not a confirmed coaching appointment. Open ${shareUrl} to log today's drill or request a coach.`,
    )}`,
    `URL:${shareUrl}`,
    'STATUS:TENTATIVE',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ];
  return lines.join('\r\n');
}
