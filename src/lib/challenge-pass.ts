/**
 * The public "join this month's challenge" flow: a visitor picks a level, how they want to
 * take part and a kickoff slot, and gets a challenge pass with a WhatsApp confirmation and a
 * calendar file. Pure helpers so the flow can be unit tested.
 */
import { studioWindowInZone, isStudioZone, zoneCity } from './studio-time';

export const CHALLENGE_LEVELS = [
  {
    id: 'beginner',
    label: 'Beginner',
    emoji: '🌱',
    plan: 'About half the daily target, with your coach checking form at the kickoff.',
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    emoji: '🔥',
    plan: 'The full daily target, with one coach check-in a week.',
  },
  {
    id: 'advanced',
    label: 'Advanced',
    emoji: '🚀',
    plan: 'The full target plus a weekly progression your coach sets for you.',
  },
] as const;

export const CHALLENGE_MODES = [
  {
    id: 'studio',
    label: 'Kick off at the studio',
    hint: 'Free 30-minute assessment in Saligramam',
    emoji: '🏋️',
    recommended: true,
  },
  {
    id: 'online',
    label: 'Online with a coach',
    hint: 'A 1-on-1 video kickoff, anywhere',
    emoji: '🌍',
    recommended: false,
  },
  {
    id: 'app',
    label: 'Solo in the app',
    hint: 'Log progress and climb the leaderboard',
    emoji: '📱',
    recommended: false,
  },
] as const;

export const KICKOFF_SLOTS = [
  { id: 'morning', label: 'Morning', from: 7, to: 9 },
  { id: 'evening', label: 'Evening', from: 18, to: 20 },
] as const;

export type ChallengeLevel = (typeof CHALLENGE_LEVELS)[number]['id'];
export type ChallengeMode = (typeof CHALLENGE_MODES)[number]['id'];
export type KickoffSlot = (typeof KICKOFF_SLOTS)[number]['id'];

const IST_MINUTES = 330;

/** The next `count` studio days (Monday to Saturday) from tomorrow, as IST dates. */
export function kickoffDays(now: Date, count = 6): string[] {
  const days: string[] = [];
  const ist = new Date(now.getTime() + IST_MINUTES * 60_000);
  for (let offset = 1; days.length < count && offset < 14; offset += 1) {
    const day = new Date(
      Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + offset),
    );
    if (day.getUTCDay() !== 0) days.push(day.toISOString().slice(0, 10));
  }
  return days;
}

/** The instant a kickoff starts (IST date + slot start). */
export function kickoffInstant(day: string, slot: KickoffSlot) {
  const [year, month, date] = day.split('-').map(Number);
  const from = KICKOFF_SLOTS.find((item) => item.id === slot)!.from;
  return new Date(Date.UTC(year, month - 1, date, from) - IST_MINUTES * 60_000);
}

export function formatKickoffDay(day: string, locale?: string) {
  const [year, month, date] = day.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(Date.UTC(year, month - 1, date, 12)));
}

/** A short, readable pass code (no ambiguous characters). */
export function passCode(random: () => number = Math.random) {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 5 }, () => alphabet[Math.floor(random() * alphabet.length)]).join('');
}

export type ChallengePass = {
  challenge: string;
  level: ChallengeLevel;
  mode: ChallengeMode;
  day: string;
  slot: KickoffSlot;
  name: string;
  code: string;
};

export function slotLabel(slot: KickoffSlot, zone: string, now: Date) {
  const item = KICKOFF_SLOTS.find((value) => value.id === slot)!;
  const studio = `${item.label} · ${item.from > 12 ? item.from - 12 : item.from} ${item.from >= 12 ? 'PM' : 'AM'} IST`;
  return isStudioZone(zone)
    ? studio
    : `${studio} (${studioWindowInZone(now, zone, item.from, item.to)} ${zoneCity(zone)} time)`;
}

export function passMessage(pass: ChallengePass, zone: string, now: Date) {
  const level = CHALLENGE_LEVELS.find((item) => item.id === pass.level)!;
  const mode = CHALLENGE_MODES.find((item) => item.id === pass.mode)!;
  return [
    `Hi Geez Squad! 🏆 I want to join the ${pass.challenge} challenge.`,
    pass.name.trim() ? `• Name: ${pass.name.trim()}` : null,
    `• Level: ${level.label}`,
    `• How: ${mode.label}`,
    `• Kickoff: ${formatKickoffDay(pass.day, 'en-IN')}, ${slotLabel(pass.slot, zone, now)}`,
    `• Pass: ${pass.code}`,
    'Please confirm my kickoff slot.',
  ]
    .filter(Boolean)
    .join('\n');
}

const icsText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/[,;]/g, (match) => `\\${match}`);
const icsDate = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** An iCalendar file for the kickoff (held until the studio confirms on WhatsApp). */
export function passCalendar(pass: ChallengePass, location: string, now: Date) {
  const start = kickoffInstant(pass.day, pass.slot);
  const end = new Date(start.getTime() + 45 * 60_000);
  const mode = CHALLENGE_MODES.find((item) => item.id === pass.mode)!;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Geez Squad//Challenge pass//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${pass.code}-${pass.day}@geezsquad`,
    `DTSTAMP:${icsDate(now)}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(`Geez Squad: ${pass.challenge} kickoff`)}`,
    `DESCRIPTION:${icsText(`${mode.label}. Pass ${pass.code}. The studio confirms your slot on WhatsApp.`)}`,
    `LOCATION:${icsText(pass.mode === 'studio' ? location : 'Online video session')}`,
    'STATUS:TENTATIVE',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
