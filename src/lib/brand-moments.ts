/**
 * Adaptive brand moments for the public landing page: the logo, greeting and hero
 * accents follow the visitor's local time of day and the studio's festival calendar.
 *
 * Pure and deterministic: callers pass the instant and an IANA time zone, so the server
 * render (studio time, Asia/Kolkata) and the client update (visitor time zone) agree on
 * the rules. Festival dates that move every year are listed per year; extend
 * `MOVABLE_EVENTS` when a new year's dates are published.
 */
export const STUDIO_TIME_ZONE = 'Asia/Kolkata';

export type DayPart = 'dawn' | 'morning' | 'afternoon' | 'evening' | 'night';

export type BrandEventId =
  | 'new-year'
  | 'pongal'
  | 'republic-day'
  | 'womens-day'
  | 'holi'
  | 'world-health-day'
  | 'yoga-day'
  | 'independence-day'
  | 'diwali'
  | 'christmas'
  | 'new-years-eve';

export type BrandEvent = {
  id: BrandEventId;
  name: string;
  /** Short line shown in the moment ribbon. */
  message: string;
  /** Accessory drawn on the logo mark. */
  accessory:
    'confetti' | 'pot' | 'tricolor' | 'bloom' | 'splash' | 'heart' | 'lotus' | 'diya' | 'star';
};

type FixedEvent = BrandEvent & { month: number; day: number; before?: number; after?: number };
type MovableEvent = BrandEvent & { dates: Record<number, string>; before?: number; after?: number };

const FIXED_EVENTS: FixedEvent[] = [
  {
    id: 'new-year',
    name: 'New Year',
    message: 'New year, stronger you. Book your first session of the year.',
    accessory: 'confetti',
    month: 1,
    day: 1,
    after: 2,
  },
  {
    id: 'pongal',
    name: 'Pongal',
    message: 'Happy Pongal! Celebrate well, then move well with the squad.',
    accessory: 'pot',
    month: 1,
    day: 14,
    before: 1,
    after: 2,
  },
  {
    id: 'republic-day',
    name: 'Republic Day',
    message: 'Happy Republic Day. Strong people, strong nation.',
    accessory: 'tricolor',
    month: 1,
    day: 26,
  },
  {
    id: 'womens-day',
    name: 'International Women’s Day',
    message: 'Celebrating every strong woman in the squad.',
    accessory: 'bloom',
    month: 3,
    day: 8,
  },
  {
    id: 'world-health-day',
    name: 'World Health Day',
    message: 'World Health Day: one mobility flow today is a win.',
    accessory: 'heart',
    month: 4,
    day: 7,
  },
  {
    id: 'yoga-day',
    name: 'International Yoga Day',
    message: 'Yoga Day: breathe, open up, and move with control.',
    accessory: 'lotus',
    month: 6,
    day: 21,
  },
  {
    id: 'independence-day',
    name: 'Independence Day',
    message: 'Happy Independence Day. Freedom to move, every day.',
    accessory: 'tricolor',
    month: 8,
    day: 15,
  },
  {
    id: 'christmas',
    name: 'Christmas',
    message: 'Merry Christmas from Geez Squad. Rest, recover, celebrate.',
    accessory: 'star',
    month: 12,
    day: 25,
    before: 1,
  },
  {
    id: 'new-years-eve',
    name: 'New Year’s Eve',
    message: 'Last session of the year? Finish it strong.',
    accessory: 'confetti',
    month: 12,
    day: 31,
  },
];

const MOVABLE_EVENTS: MovableEvent[] = [
  {
    id: 'diwali',
    name: 'Diwali',
    message: 'Happy Diwali! Light up your training with the squad.',
    accessory: 'diya',
    dates: { 2026: '2026-11-08', 2027: '2027-10-29', 2028: '2028-10-17' },
    before: 2,
    after: 1,
  },
  {
    id: 'holi',
    name: 'Holi',
    message: 'Happy Holi! Bring the colour to every set.',
    accessory: 'splash',
    dates: { 2026: '2026-03-04', 2027: '2027-03-22', 2028: '2028-03-11' },
    after: 1,
  },
];

export const BRAND_EVENT_IDS = [...FIXED_EVENTS, ...MOVABLE_EVENTS].map((e) => e.id);

const DAY_MS = 86400000;

/** Local calendar parts of `at` in `timeZone`; falls back to the studio zone for unknown zones. */
export function zonedParts(at: Date, timeZone: string) {
  let zone = timeZone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
  } catch {
    zone = STUDIO_TIME_ZONE;
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      hourCycle: 'h23',
      weekday: 'short',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return {
    zone,
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    weekday: String(parts.weekday),
  };
}

export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 16) return 'afternoon';
  if (hour >= 16 && hour < 20) return 'evening';
  return 'night';
}

const dayNumber = (year: number, month: number, day: number) =>
  Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);

/** The festival whose window holds the given local calendar day, if any. */
export function eventOn(year: number, month: number, day: number): BrandEvent | null {
  const today = dayNumber(year, month, day);
  const within = (center: number, before = 0, after = 0) =>
    today >= center - before && today <= center + after;
  for (const event of MOVABLE_EVENTS) {
    for (const candidateYear of [year - 1, year, year + 1]) {
      const date = event.dates[candidateYear];
      if (!date) continue;
      const [y, m, d] = date.split('-').map(Number);
      if (within(dayNumber(y, m, d), event.before, event.after)) return strip(event);
    }
  }
  for (const event of FIXED_EVENTS) {
    for (const candidateYear of [year - 1, year, year + 1]) {
      if (within(dayNumber(candidateYear, event.month, event.day), event.before, event.after))
        return strip(event);
    }
  }
  return null;
}

function strip(event: BrandEvent): BrandEvent {
  return {
    id: event.id,
    name: event.name,
    message: event.message,
    accessory: event.accessory,
  };
}

export function eventById(id: string): BrandEvent | null {
  const event = [...FIXED_EVENTS, ...MOVABLE_EVENTS].find((e) => e.id === id);
  return event ? strip(event) : null;
}

export type BrandMoment = {
  zone: string;
  dayPart: DayPart;
  event: BrandEvent | null;
  greeting: string;
  /** Studio schedule hint for the visitor's local time. */
  hint: string;
  weekday: string;
};

const GREETINGS: Record<DayPart, string> = {
  dawn: 'Rise and move',
  morning: 'Good morning, squad',
  afternoon: 'Afternoon reset',
  evening: 'Evening grind',
  night: 'Rest, recover, return',
};

const HINTS: Record<DayPart, string> = {
  dawn: 'Early batches start at 6 AM: mobility first, then strength.',
  morning: 'Morning 1-on-1 slots are open for online coaching.',
  afternoon: 'Quick 20-minute mobility flow? Your coach can go live.',
  evening: 'Peak hour at the studio: strength and conditioning batches.',
  night: 'Recovery matters. Stretch, hydrate, sleep. See you tomorrow.',
};

/**
 * The brand moment for an instant in a time zone. `override` previews a day part or
 * festival (for example `?moment=diwali`) and is ignored when it names neither.
 */
export function brandMoment(at: Date, timeZone: string, override?: string | null): BrandMoment {
  const parts = zonedParts(at, timeZone);
  let part = dayPart(parts.hour);
  let event = eventOn(parts.year, parts.month, parts.day);
  if (override) {
    const forced = eventById(override);
    if (forced) event = forced;
    else if ((Object.keys(GREETINGS) as DayPart[]).includes(override as DayPart)) {
      part = override as DayPart;
      event = null;
    }
  }
  const sunday = parts.weekday === 'Sun';
  return {
    zone: parts.zone,
    dayPart: part,
    event,
    greeting: event ? event.name : GREETINGS[part],
    hint: event
      ? event.message
      : sunday
        ? 'Sunday is for recovery. Light mobility and a long walk count.'
        : HINTS[part],
    weekday: parts.weekday,
  };
}

/** Whole days, hours and minutes until the end of the local month (for monthly challenges). */
export function untilMonthEnd(at: Date, timeZone: string) {
  const parts = zonedParts(at, timeZone);
  const lastDay = new Date(Date.UTC(parts.year, parts.month, 0)).getUTCDate();
  const daysLeft = Math.max(0, lastDay - parts.day);
  return { daysLeft, lastDay, dayOfMonth: parts.day, month: parts.month, year: parts.year };
}
