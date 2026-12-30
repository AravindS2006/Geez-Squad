import 'server-only';
import { db } from './db';
import { sendMail } from './mail';
import { getEmailPolicy } from './email-policy.mjs';
import { siteOrigin } from './site';
import { errorContext, logEvent } from './logger';
import { participation } from './member-access';
import { studioToday } from './studio-operations';
import {
  dueReminder,
  LOOKAHEAD_MS,
  sessionReminderEmail,
  type ReminderKind,
} from './session-reminders';
import {
  extractWhatsAppReminderKinds,
  WHATSAPP_DAY_MS,
  WHATSAPP_REMINDER_DAILY_PER_USER,
  whatsappReminderKind,
} from './whatsapp';
import {
  consumeWhatsAppWindowLimit,
  sendWhatsAppSessionReminder,
  whatsAppRemindersEnabled,
} from './whatsapp-server';

const BATCH = 300;
/** Stop starting new pages after this long, so a run always finishes inside maxDuration. */
const TIME_BUDGET_MS = 40_000;

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';

/** Off unless SESSION_REMINDER_EMAILS=on and email delivery is configured. */
export function sessionRemindersEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.SESSION_REMINDER_EMAILS === 'on' && getEmailPolicy(env).deliveryEnabled;
}

async function loadHostNames(hostIds: readonly (string | null)[]) {
  const unique = [...new Set(hostIds.flatMap((id) => (id ? [id] : [])))];
  if (!unique.length) return new Map<string, string>();
  const rows = await db.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  });
  return new Map(rows.map((row) => [row.id, row.name]));
}

async function sendDueEmailReminders(options: { classId?: string }, now: Date, started: number) {
  let sent = 0;
  for (let page = 0; Date.now() - started < TIME_BUDGET_MS; page++) {
    const enrollments = await db.enrollment.findMany({
      where: {
        ...(options.classId ? { classId: options.classId } : {}),
        user: { emailVerified: true },
        class: {
          status: 'scheduled',
          startsAt: { gt: now, lte: new Date(now.getTime() + LOOKAHEAD_MS) },
          studio: { status: 'active' },
        },
      },
      select: {
        id: true,
        userId: true,
        user: { select: { email: true, name: true } },
        class: {
          select: {
            studioId: true,
            hostId: true,
            title: true,
            startsAt: true,
            duration: true,
            studio: { select: { name: true } },
          },
        },
        reminders: { select: { kind: true, startsAt: true } },
      },
      // Soonest sessions first, so the most urgent reminders never wait behind later ones.
      orderBy: [{ class: { startsAt: 'asc' } }, { id: 'asc' }],
      skip: page * BATCH,
      take: BATCH,
    });
    const hosts = await loadHostNames(enrollments.map((row) => row.class.hostId));
    for (const row of enrollments) {
      const start = row.class.startsAt;
      // Reminders for an earlier start time (before a reschedule) do not count.
      const already = row.reminders
        .filter(
          (entry) =>
            entry.startsAt.getTime() === start.getTime() && !entry.kind.startsWith('whatsapp:'),
        )
        .map((entry) => entry.kind as ReminderKind);
      const kind = dueReminder(start, now, already);
      if (!kind) continue;
      // A paused or archived member, or one without a term for that day, gets nothing.
      const eligible = await participation(row.class.studioId, row.userId, studioToday(start));
      if (!eligible.allowed) continue;
      let claimId: string;
      try {
        claimId = (
          await db.sessionReminder.create({
            data: { enrollmentId: row.id, kind, startsAt: start },
            select: { id: true },
          })
        ).id;
      } catch (error) {
        if (isUniqueViolation(error)) continue;
        throw error;
      }
      try {
        await sendMail(
          row.user.email,
          sessionReminderEmail({
            kind,
            traineeName: row.user.name,
            title: row.class.title,
            startsAt: start,
            durationMinutes: row.class.duration,
            coachName: row.class.hostId ? (hosts.get(row.class.hostId) ?? null) : null,
            studioName: row.class.studio.name,
            appUrl: siteOrigin(),
          }),
        );
        sent++;
      } catch (error) {
        await db.sessionReminder.deleteMany({ where: { id: claimId } }).catch(() => {});
        logEvent('error', 'session_reminder_failed', { kind, ...errorContext(error) });
      }
    }
    if (enrollments.length < BATCH) break;
  }
  return sent;
}

async function sendDueWhatsAppReminders(options: { classId?: string }, now: Date, started: number) {
  let sent = 0;
  for (let page = 0; Date.now() - started < TIME_BUDGET_MS; page++) {
    const enrollments = await db.enrollment.findMany({
      where: {
        ...(options.classId ? { classId: options.classId } : {}),
        user: { whatsappConsent: { is: { verifiedAt: { not: null } } } },
        class: {
          status: 'scheduled',
          startsAt: { gt: now, lte: new Date(now.getTime() + LOOKAHEAD_MS) },
          studio: { status: 'active' },
        },
      },
      select: {
        id: true,
        userId: true,
        user: {
          select: {
            name: true,
            whatsappConsent: { select: { phone: true, verifiedAt: true } },
          },
        },
        class: {
          select: {
            studioId: true,
            hostId: true,
            title: true,
            startsAt: true,
            duration: true,
            studio: { select: { name: true } },
          },
        },
        reminders: { select: { kind: true, startsAt: true } },
      },
      orderBy: [{ class: { startsAt: 'asc' } }, { id: 'asc' }],
      skip: page * BATCH,
      take: BATCH,
    });
    const hosts = await loadHostNames(enrollments.map((row) => row.class.hostId));
    for (const row of enrollments) {
      const consent = row.user.whatsappConsent;
      if (!consent || !consent.verifiedAt || !consent.phone) continue;
      const start = row.class.startsAt;
      const already = extractWhatsAppReminderKinds(row.reminders, start);
      const kind = dueReminder(start, now, already);
      if (!kind) continue;
      const eligible = await participation(row.class.studioId, row.userId, studioToday(start));
      if (!eligible.allowed) continue;
      let claimId: string;
      try {
        claimId = (
          await db.sessionReminder.create({
            data: { enrollmentId: row.id, kind: whatsappReminderKind(kind), startsAt: start },
            select: { id: true },
          })
        ).id;
      } catch (error) {
        if (isUniqueViolation(error)) continue;
        throw error;
      }
      const limit = await consumeWhatsAppWindowLimit(
        'rem24h',
        row.userId,
        WHATSAPP_DAY_MS,
        WHATSAPP_REMINDER_DAILY_PER_USER,
        now.getTime(),
      );
      if (!limit.allowed) {
        await db.sessionReminder.deleteMany({ where: { id: claimId } }).catch(() => {});
        logEvent('warn', 'whatsapp_session_reminder_rate_limited', {
          provider: 'whatsapp_cloud',
          action: kind,
        });
        continue;
      }
      try {
        await sendWhatsAppSessionReminder({
          phone: consent.phone,
          kind,
          traineeName: row.user.name,
          title: row.class.title,
          startsAt: start,
          durationMinutes: row.class.duration,
          coachName: row.class.hostId ? (hosts.get(row.class.hostId) ?? null) : null,
          studioName: row.class.studio.name,
        });
        sent++;
      } catch (error) {
        await db.sessionReminder.deleteMany({ where: { id: claimId } }).catch(() => {});
        logEvent('error', 'whatsapp_session_reminder_failed', {
          provider: 'whatsapp_cloud',
          action: kind,
          ...errorContext(error),
        });
      }
    }
    if (enrollments.length < BATCH) break;
  }
  return sent;
}

/**
 * Sends the one due live-session reminder (booked, the day before, about an hour before) per
 * enrollment over email and/or verified opt-in WhatsApp Cloud API. Called by the cron sender
 * for every studio, and right after a coach schedules or edits a session for that one session
 * (`classId`), so a new booking does not wait for the next scheduled run.
 *
 * Only enrolled trainees who may still take part (the same rule as joining: an active studio
 * member with a term covering the session day) receive reminders. Email requires a verified
 * email address; WhatsApp requires an explicit `WhatsAppConsent` record with `verifiedAt` set.
 * Each channel claims its own `SessionReminder` row (`kind` or `whatsapp:<kind>`) before
 * sending so concurrent runs never duplicate, and releases it on delivery failure for retry.
 */
export async function sendDueSessionReminders(options: { classId?: string } = {}) {
  const emailEnabled = sessionRemindersEnabled();
  const whatsappEnabled = whatsAppRemindersEnabled();
  if (!emailEnabled && !whatsappEnabled) return { sent: 0, skipped: 'disabled' as const };
  const now = new Date();
  const started = Date.now();
  const sent = emailEnabled ? await sendDueEmailReminders(options, now, started) : 0;
  if (!whatsappEnabled) return { sent };
  const whatsappSent = await sendDueWhatsAppReminders(options, now, started);
  return { sent, whatsappSent };
}
