/**
 * Live-session emails for enrolled trainees: a "booked" confirmation, a reminder the day
 * before and one about an hour before. Pure, so the timing rule and the template can be unit
 * tested; `/api/session-reminders/cron` sends them and records each one in `SessionReminder`
 * (unique per enrollment, kind and start time, so nothing is sent twice and a rescheduled
 * session gets fresh reminders).
 */
import { renderEmail, type RenderedEmail } from './email-templates';

export type ReminderKind = 'booked' | 'day' | 'hour';
export const REMINDER_KINDS: ReminderKind[] = ['booked', 'day', 'hour'];

const MINUTE = 60_000;
/**
 * The "about an hour" reminder goes out in the last 90 minutes before the start. The sender
 * runs every 15 minutes and a scheduled run can be late, so the window is wider than an hour.
 */
export const HOUR_WINDOW_MS = 90 * MINUTE;
export const DAY_WINDOW_MS = 24 * 60 * MINUTE;
/** How far ahead the sender looks for sessions (a booking further out waits until then). */
export const LOOKAHEAD_MS = 14 * DAY_WINDOW_MS;

/**
 * The one email an enrollment needs now, or null. Only the most urgent one is sent: a booking
 * made the evening before gets the day reminder (not a separate "booked" email too), and one
 * made 30 minutes before gets only the hour reminder. Nothing once the session has started.
 */
export function dueReminder(
  startsAt: Date,
  now: Date,
  sent: readonly ReminderKind[],
): ReminderKind | null {
  const until = startsAt.getTime() - now.getTime();
  if (until <= 0 || until > LOOKAHEAD_MS) return null;
  if (until <= HOUR_WINDOW_MS) return sent.includes('hour') ? null : 'hour';
  if (until <= DAY_WINDOW_MS) return sent.includes('day') || sent.includes('hour') ? null : 'day';
  return sent.length ? null : 'booked';
}

const STUDIO_ZONE = 'Asia/Kolkata';

/** "Wednesday, 2 December · 6:30 pm – 7:15 pm IST", in the studio's time zone. */
export function sessionTimeLabel(startsAt: Date, durationMinutes: number) {
  const day = new Intl.DateTimeFormat('en-IN', {
    timeZone: STUDIO_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(startsAt);
  const time = new Intl.DateTimeFormat('en-IN', {
    timeZone: STUDIO_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  });
  const end = new Date(startsAt.getTime() + durationMinutes * MINUTE);
  return `${day} · ${time.format(startsAt)} – ${time.format(end)} IST`;
}

export type SessionReminderInput = {
  kind: ReminderKind;
  traineeName: string | null;
  title: string;
  startsAt: Date;
  durationMinutes: number;
  coachName: string | null;
  studioName: string;
  appUrl: string;
};

export function sessionReminderEmail(input: SessionReminderInput): RenderedEmail {
  const when = sessionTimeLabel(input.startsAt, input.durationMinutes);
  const first = (input.traineeName || '').trim().split(/\s+/)[0];
  const coach = input.coachName ? ` with coach ${input.coachName}` : '';
  const copy = {
    booked: {
      subject: `Booked: ${input.title}, ${when}`,
      preheader: `You're booked for ${input.title}${coach}.`,
      eyebrow: 'Live session booked',
      heading: 'You’re booked in.',
      lead: `You have a live video session${coach} at ${input.studioName}.`,
    },
    day: {
      subject: `Tomorrow: ${input.title}, ${when}`,
      preheader: `Reminder: ${input.title}${coach} is coming up.`,
      eyebrow: 'Session reminder',
      heading: 'See you soon.',
      lead: `A reminder that your live video session${coach} at ${input.studioName} is coming up.`,
    },
    hour: {
      subject: `Starting soon: ${input.title}`,
      preheader: `${input.title}${coach} starts within the hour.`,
      eyebrow: 'Starting soon',
      heading: 'Time to warm up.',
      lead: `Your live video session${coach} at ${input.studioName} starts within the hour.`,
    },
  }[input.kind];
  return renderEmail({
    subject: copy.subject,
    preheader: copy.preheader,
    eyebrow: copy.eyebrow,
    heading: copy.heading,
    greeting: first ? `Hi ${first},` : 'Hi there,',
    paragraphs: [copy.lead, `${input.title}: ${when}.`],
    steps: [
      'Find a spot where your whole body fits in the camera, with light in front of you',
      'Keep water and a towel close by',
      'Open the session from Live sessions a few minutes early and turn on your camera',
    ],
    action: { label: 'Open Live sessions', url: `${input.appUrl}/app?view=sessions` },
    note: 'Can’t make it? Message your coach in the app so they can plan around it.',
    reason: `You’re receiving this because ${input.studioName} booked you into this live session.`,
  });
}
