/**
 * Shared calendar model, timezone/week math, collision detection, and RFC 5545 (.ics)
 * export helpers for unifying physical StudioClass and online ClassSession schedules.
 * Pure module safe for both server routes and client components.
 */
import { classOverlap, type OperationsData } from './studio-operations';
import { formatTime, formatWeekday, isStudioZone, STUDIO_ZONE, zoneDay } from './studio-time';
import type { WorkspaceData } from './types';

export type CalendarEventKind = 'online' | 'physical';
export type CalendarEventStatus = 'live' | 'scheduled' | 'completed' | 'cancelled';
export type CalendarBookingStatus =
  'booked' | 'waitlisted' | 'cancelled' | 'enrolled' | 'hosting' | null;

export type CalendarRosterEntry = {
  id: string;
  name: string;
  status: 'booked' | 'waitlisted';
  queueOrder?: number | null;
};

export type CalendarEvent = {
  /** Namespaced stable ID: `online:${id}` or `physical:${id}`. */
  key: string;
  /** Underlying record ID (`ClassSession.id` or `StudioClass.id`). */
  id: string;
  kind: CalendarEventKind;
  /** RFC 5545 UID invariant across reschedules, edits, and cancellations. */
  uid: string;
  title: string;
  startsAt: string;
  duration: number;
  endsAt: string;
  status: CalendarEventStatus;
  hostId: string | null;
  hostName: string;
  location: string;
  capacity: number;
  bookedCount: number;
  waitlistCount: number;
  viewerStatus: CalendarBookingStatus;
  waitlistPosition: number | null;
  canOpenRoom: boolean;
  canManage: boolean;
  eligibleToBook: boolean;
  sequence: number;
  /** Present only for callers authorized to inspect the roster (admin or class host). */
  roster?: CalendarRosterEntry[];
};

export type CalendarResponse = {
  weekStart: string;
  weekEnd: string;
  timeZone: string;
  role: 'admin' | 'coach' | 'trainee';
  events: CalendarEvent[];
  truncated: boolean;
};

export type EventCollision = {
  kind: 'host' | 'room' | 'personal';
  withKey: string;
  withTitle: string;
  label: string;
};

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const EVENT_KEY_RE = /^(online|physical):([A-Za-z0-9._-]{1,100})$/;
const VALID_STATUSES = new Set<CalendarEventStatus>([
  'live',
  'scheduled',
  'completed',
  'cancelled',
]);

export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 80) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function validTimeZone(value?: string | null): string {
  return value && isValidTimeZone(value) ? value : STUDIO_ZONE;
}

export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d, 12));
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function calendarEventKey(kind: CalendarEventKind, id: string): string {
  return `${kind}:${id}`;
}

export function parseEventKey(raw: string): { kind: CalendarEventKind; id: string } | null {
  const match = EVENT_KEY_RE.exec(raw);
  if (!match) return null;
  return { kind: match[1] as CalendarEventKind, id: match[2] };
}

/** Stable RFC 5545 UID matching the existing `@geezsquad` convention in challenge-pass.ts. */
export function calendarEventUid(kind: CalendarEventKind, id: string): string {
  const safeId = id.replace(/[^A-Za-z0-9._-]/g, '-');
  return `${kind}-${safeId}@geezsquad`;
}

export function normalizeEventStatus(value: string): CalendarEventStatus {
  return VALID_STATUSES.has(value as CalendarEventStatus)
    ? (value as CalendarEventStatus)
    : 'scheduled';
}

export function zoneDayKey(value: string | Date, timeZone: string): string {
  const date = value instanceof Date ? value : new Date(value);
  return zoneDay(date, validTimeZone(timeZone));
}

export function addCalendarDays(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Monday (`YYYY-MM-DD`) of the ISO week containing `day`. */
export function weekStartDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  const offsetFromMonday = (weekday + 6) % 7;
  return addCalendarDays(day, -offsetFromMonday);
}

/** Seven `YYYY-MM-DD` keys from Monday through Sunday. */
export function weekDays(anchorDay: string): string[] {
  const monday = weekStartDay(anchorDay);
  return Array.from({ length: 7 }, (_, index) => addCalendarDays(monday, index));
}

export function shiftWeek(anchorDay: string, deltaWeeks: number): string {
  return addCalendarDays(weekStartDay(anchorDay), deltaWeeks * 7);
}

/**
 * Wide UTC query bounds around a calendar week (`±1` day cushion) so every timezone
 * offset from UTC-12 to UTC+14 captures boundary and midnight-crossing sessions.
 */
export function weekQueryBounds(anchorDay: string): { from: Date; to: Date } {
  const monday = weekStartDay(anchorDay);
  const from = new Date(Date.parse(`${monday}T00:00:00.000Z`) - DAY_MS);
  const to = new Date(Date.parse(`${addCalendarDays(monday, 7)}T00:00:00.000Z`) + DAY_MS);
  return { from, to };
}

/**
 * Local calendar days (`YYYY-MM-DD`) occupied by an event in `timeZone`. Subtracting
 * 1 ms from `endMs` keeps sessions that end at exact midnight on their starting day.
 */
export function eventDaysInZone(
  event: Pick<CalendarEvent, 'startsAt' | 'duration'>,
  timeZone: string,
): string[] {
  const zone = validTimeZone(timeZone);
  const startMs = Date.parse(event.startsAt);
  if (!Number.isFinite(startMs)) return [];
  const endMs = startMs + Math.max(0, event.duration) * MINUTE_MS;
  const startDay = zoneDay(new Date(startMs), zone);
  const endDay = zoneDay(new Date(Math.max(startMs, endMs - 1)), zone);
  const days = [startDay];
  let cursor = startDay;
  while (cursor < endDay && days.length < 7) {
    cursor = addCalendarDays(cursor, 1);
    days.push(cursor);
  }
  return days;
}

export function eventOverlapsWeek(
  event: Pick<CalendarEvent, 'startsAt' | 'duration'>,
  days: readonly string[],
  timeZone: string,
): boolean {
  const weekSet = new Set(days);
  return eventDaysInZone(event, timeZone).some((day) => weekSet.has(day));
}

export function groupEventsByDay(
  events: readonly CalendarEvent[],
  days: readonly string[],
  timeZone: string,
): { day: string; events: CalendarEvent[] }[] {
  const buckets = new Map<string, CalendarEvent[]>(days.map((day) => [day, []]));
  for (const event of events) {
    for (const day of eventDaysInZone(event, timeZone)) {
      const list = buckets.get(day);
      if (list) list.push(event);
    }
  }
  return days.map((day) => ({
    day,
    events: (buckets.get(day) ?? []).sort(
      (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.key.localeCompare(b.key),
    ),
  }));
}

export function formatWeekRangeLabel(days: readonly string[], locale = 'en-IN'): string {
  if (!days.length) return '';
  const first = new Date(`${days[0]}T12:00:00Z`);
  const last = new Date(`${days[days.length - 1]}T12:00:00Z`);
  const sameYear = days[0].slice(0, 4) === days[days.length - 1].slice(0, 4);
  const sameMonth = sameYear && days[0].slice(5, 7) === days[days.length - 1].slice(5, 7);
  if (sameMonth) {
    const startNum = Number(days[0].slice(8, 10));
    const endLabel = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(last);
    return `${startNum} – ${endLabel}`;
  }
  const startLabel = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(first);
  const endLabel = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(last);
  return `${startLabel} – ${endLabel}`;
}

export function formatDayHeading(day: string, locale = 'en-IN'): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

export function formatWeekdayShort(day: string, locale = 'en-IN'): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

/**
 * Local start–end time range in the viewer's timezone, plus studio time (`IST`) when
 * viewing outside India (including studio weekday when the calendar day differs).
 */
export function eventRangeInZone(
  event: Pick<CalendarEvent, 'startsAt' | 'duration'>,
  timeZone: string,
  locale = 'en-IN',
) {
  const zone = validTimeZone(timeZone);
  const start = new Date(event.startsAt);
  const end = new Date(start.getTime() + Math.max(0, event.duration) * MINUTE_MS);
  const localStart = formatTime(start, zone, locale);
  const localEnd = formatTime(end, zone, locale);
  const localRange = `${localStart} – ${localEnd}`;
  const crossesMidnight =
    zoneDay(start, zone) !== zoneDay(new Date(Math.max(start.getTime(), end.getTime() - 1)), zone);
  if (isStudioZone(zone)) {
    return { localRange, studioRange: null as string | null, crossesMidnight };
  }
  const studioStart = formatTime(start, STUDIO_ZONE, locale);
  const studioEnd = formatTime(end, STUDIO_ZONE, locale);
  const dayDiffers = zoneDay(start, zone) !== zoneDay(start, STUDIO_ZONE);
  const studioRange = `${dayDiffers ? `${formatWeekday(start, STUDIO_ZONE, locale)} ` : ''}${studioStart} – ${studioEnd} IST`;
  return { localRange, studioRange, crossesMidnight };
}

/** Preserve waitlist FIFO queue order across booking views and rosters. */
export function sortWaitlistQueue<T extends { id: string; queueOrder?: number | null }>(
  entries: readonly T[],
): T[] {
  return [...entries].sort(
    (a, b) =>
      (a.queueOrder ?? Number.MAX_SAFE_INTEGER) - (b.queueOrder ?? Number.MAX_SAFE_INTEGER) ||
      a.id.localeCompare(b.id),
  );
}

const isActiveEvent = (event: CalendarEvent) =>
  event.status === 'scheduled' || event.status === 'live';
const isCommittedStatus = (status: CalendarBookingStatus) =>
  status === 'hosting' || status === 'enrolled' || status === 'booked';

/**
 * Flags overlapping scheduled/live events visible to the viewer:
 * - Same host across physical and online sessions (`host`)
 * - Same physical studio room (`room`)
 * - Same viewer personally enrolled/booked/hosting both (`personal`)
 * Back-to-back sessions (`end === nextStart`) and different hosts/rooms never collide.
 */
export function detectEventCollisions(
  events: readonly CalendarEvent[],
): Map<string, EventCollision[]> {
  const active = events.filter(isActiveEvent);
  const map = new Map<string, EventCollision[]>();
  const add = (key: string, collision: EventCollision) => {
    const existing = map.get(key) ?? [];
    existing.push(collision);
    map.set(key, existing);
  };
  for (let i = 0; i < active.length; i += 1) {
    const a = active[i];
    for (let j = i + 1; j < active.length; j += 1) {
      const b = active[j];
      if (!classOverlap(a, b)) continue;
      const sameHost = Boolean(a.hostId && b.hostId && a.hostId === b.hostId);
      const roomA = a.kind === 'physical' ? a.location.trim().toLowerCase() : '';
      const roomB = b.kind === 'physical' ? b.location.trim().toLowerCase() : '';
      const sameRoom = Boolean(roomA && roomB && roomA === roomB);
      const bothPersonal = isCommittedStatus(a.viewerStatus) && isCommittedStatus(b.viewerStatus);

      if (sameHost) {
        add(a.key, {
          kind: 'host',
          withKey: b.key,
          withTitle: b.title,
          label: `Host conflict with ${b.title}`,
        });
        add(b.key, {
          kind: 'host',
          withKey: a.key,
          withTitle: a.title,
          label: `Host conflict with ${a.title}`,
        });
      }
      if (sameRoom) {
        add(a.key, {
          kind: 'room',
          withKey: b.key,
          withTitle: b.title,
          label: `Room conflict with ${b.title}`,
        });
        add(b.key, {
          kind: 'room',
          withKey: a.key,
          withTitle: a.title,
          label: `Room conflict with ${a.title}`,
        });
      }
      if (!sameHost && bothPersonal) {
        add(a.key, {
          kind: 'personal',
          withKey: b.key,
          withTitle: b.title,
          label: `Overlaps ${b.title}`,
        });
        add(b.key, {
          kind: 'personal',
          withKey: a.key,
          withTitle: a.title,
          label: `Overlaps ${a.title}`,
        });
      }
    }
  }
  return map;
}

/** Map already-authorized `WorkspaceData.classes` into normalized online calendar events. */
export function onlineEventsFromWorkspace(data: WorkspaceData): CalendarEvent[] {
  const viewerId = data.user.id;
  return data.classes.map((c) => {
    const canManage = Boolean(
      c.permissions?.canManage ??
      (data.permissions?.admin || (data.user.role === 'coach' && c.coachId === viewerId)),
    );
    const enrolled = c.participants.some((p) => p.id === viewerId);
    const startMs = Date.parse(c.startsAt);
    const endMs = startMs + c.duration * MINUTE_MS;
    const status = normalizeEventStatus(c.status);
    return {
      key: calendarEventKey('online', c.id),
      id: c.id,
      kind: 'online',
      uid: calendarEventUid('online', c.id),
      title: c.title,
      startsAt: c.startsAt,
      duration: c.duration,
      endsAt: Number.isFinite(endMs) ? new Date(endMs).toISOString() : c.startsAt,
      status,
      hostId: c.coachId || null,
      hostName: c.coachName,
      location: 'Online live room',
      capacity: c.capacity,
      bookedCount: c.participantCount ?? c.participants.length,
      waitlistCount: 0,
      viewerStatus: canManage ? 'hosting' : enrolled ? 'enrolled' : null,
      waitlistPosition: null,
      canOpenRoom: canManage || enrolled,
      canManage,
      eligibleToBook: false,
      sequence: Math.max(0, Math.floor(c.revision ?? 0)),
      ...(canManage
        ? {
            roster: c.participants.map((p) => ({
              id: p.id,
              name: p.name,
              status: 'booked' as const,
            })),
          }
        : {}),
    };
  });
}

/** Map `demoOperations()` physical classes for the in-memory `/demo` workspace only. */
export function physicalEventsFromDemo(ops: OperationsData, viewerId: string): CalendarEvent[] {
  const memberNames = new Map(ops.members.map((m) => [m.id, m.name]));
  return ops.studioClasses.map((s) => {
    const booked = s.bookings.filter((b) => b.status === 'booked');
    const waiting = sortWaitlistQueue(s.bookings.filter((b) => b.status === 'waitlisted'));
    const startMs = Date.parse(s.startsAt);
    const endMs = startMs + s.duration * MINUTE_MS;
    const hostId = s.hostId ?? null;
    return {
      key: calendarEventKey('physical', s.id),
      id: s.id,
      kind: 'physical',
      uid: calendarEventUid('physical', s.id),
      title: s.title,
      startsAt: s.startsAt,
      duration: s.duration,
      endsAt: Number.isFinite(endMs) ? new Date(endMs).toISOString() : s.startsAt,
      status: normalizeEventStatus(s.status),
      hostId,
      hostName: s.trainer,
      location: s.location,
      capacity: s.capacity,
      bookedCount: booked.length,
      waitlistCount: waiting.length,
      viewerStatus: hostId === viewerId ? 'hosting' : null,
      waitlistPosition: null,
      canOpenRoom: false,
      canManage: true,
      eligibleToBook: false,
      sequence: 0,
      roster: [
        ...booked.map((b) => ({
          id: b.id,
          name: memberNames.get(b.memberId) ?? 'Member',
          status: 'booked' as const,
        })),
        ...waiting.map((b) => ({
          id: b.id,
          name: memberNames.get(b.memberId) ?? 'Member',
          status: 'waitlisted' as const,
          queueOrder: b.queueOrder ?? null,
        })),
      ],
    };
  });
}

/* -------------------- RFC 5545 iCalendar (.ics) -------------------- */

const utf8Encoder = new TextEncoder();

export function escapeIcsText(value: string, singleLine = false): string {
  const normalized = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const prepared = singleLine ? normalized.replace(/\n+/g, ' ').trim() : normalized;
  return prepared
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/[,;]/g, (match) => `\\${match}`);
}

export function formatIcsDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/**
 * RFC 5545 Section 3.1 line folding at 75 UTF-8 octets, never splitting a Unicode
 * code point or surrogate pair.
 */
export function foldIcsLine(line: string): string {
  if (utf8Encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const chBytes = utf8Encoder.encode(ch).length;
    if (bytes + chBytes > limit && current.length > 0) {
      parts.push(current);
      current = ch;
      bytes = chBytes;
      limit = 74; // Continuation line carries a leading space octet.
    } else {
      current += ch;
      bytes += chBytes;
    }
  }
  if (current) parts.push(current);
  return parts.join('\r\n ');
}

function safeAppUrl(origin: string | undefined, path: string): string | null {
  if (!origin) return null;
  try {
    const url = new URL(path, origin);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export type BuildCalendarIcsOptions = {
  calendarName?: string;
  timeZone?: string;
  now?: Date;
  appOrigin?: string;
};

/**
 * Build an RFC 5545 `.ics` payload containing only authorized schedule metadata.
 * Never embeds participant rosters, emails, phone numbers, private notes, or metrics.
 * Stable UIDs help calendar apps match revisions. Import behavior varies by app.
 */
export function buildCalendarIcs(
  events: readonly CalendarEvent[],
  options: BuildCalendarIcsOptions = {},
): string {
  const timeZone = validTimeZone(options.timeZone);
  const stamp = formatIcsDate(options.now ?? new Date());
  const calName = options.calendarName?.trim() || 'Geez Squad schedule';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Geez Squad//Weekly Agenda//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName, true)}`,
    `X-WR-TIMEZONE:${escapeIcsText(timeZone, true)}`,
  ];
  const sorted = [...events].sort(
    (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.uid.localeCompare(b.uid),
  );
  for (const event of sorted) {
    const start = new Date(event.startsAt);
    if (!Number.isFinite(start.getTime())) continue;
    const end = new Date(start.getTime() + Math.max(1, event.duration) * MINUTE_MS);
    const kindLabel = event.kind === 'online' ? 'Online live session' : 'Studio class';
    const descriptionParts = [
      kindLabel,
      `Host: ${event.hostName}`,
      `Duration: ${event.duration} min`,
      `Status: ${event.status}`,
    ];
    if (event.viewerStatus === 'waitlisted' && event.waitlistPosition) {
      descriptionParts.push(`Your booking: Waitlist #${event.waitlistPosition}`);
    } else if (event.viewerStatus) {
      descriptionParts.push(`Your status: ${event.viewerStatus}`);
    }
    const path =
      event.kind === 'online'
        ? event.canOpenRoom
          ? `/studio/${encodeURIComponent(event.id)}`
          : '/app?view=sessions'
        : event.canManage
          ? '/app?view=classes'
          : '/app?view=benefits';
    const eventUrl = safeAppUrl(options.appOrigin, path);
    const cancelled = event.status === 'cancelled' || event.viewerStatus === 'cancelled';
    const tentative =
      event.viewerStatus === 'waitlisted' || (!event.canManage && !event.viewerStatus);
    if (eventUrl) descriptionParts.push(`Open in Geez Squad: ${eventUrl}`);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(event.uid, true)}`,
      `DTSTAMP:${stamp}`,
      `SEQUENCE:${Math.max(0, Math.floor(event.sequence ?? 0))}`,
      `DTSTART:${formatIcsDate(start)}`,
      `DTEND:${formatIcsDate(end)}`,
      `STATUS:${cancelled ? 'CANCELLED' : tentative ? 'TENTATIVE' : 'CONFIRMED'}`,
      `TRANSP:${cancelled || tentative ? 'TRANSPARENT' : 'OPAQUE'}`,
      `SUMMARY:${escapeIcsText(`${event.kind === 'online' ? '[Online] ' : ''}${event.title}`, true)}`,
      `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
      `LOCATION:${escapeIcsText(event.location, true)}`,
      ...(eventUrl ? [`URL:${eventUrl}`] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function calendarExportFilename(scope: 'week' | 'upcoming' | 'event', label: string) {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `geez-squad-${scope}-${slug || 'schedule'}.ics`;
}
