/**
 * Studio time (Asia/Kolkata, UTC+5:30 all year) shown beside a visitor's own time, for
 * online clients in the US, UK, Dubai, Australia and elsewhere. Pure and Intl-based.
 */
export const STUDIO_ZONE = 'Asia/Kolkata';
const IST_OFFSET_MINUTES = 330;

/** Cities the studio coaches online, in the order the landing page shows them. */
export const CLIENT_CITIES = [
  { id: 'chennai', city: 'Chennai', country: 'India', zone: 'Asia/Kolkata', flag: '🇮🇳' },
  { id: 'dubai', city: 'Dubai', country: 'UAE', zone: 'Asia/Dubai', flag: '🇦🇪' },
  { id: 'london', city: 'London', country: 'UK', zone: 'Europe/London', flag: '🇬🇧' },
  { id: 'new-york', city: 'New York', country: 'USA', zone: 'America/New_York', flag: '🇺🇸' },
  {
    id: 'san-francisco',
    city: 'San Francisco',
    country: 'USA',
    zone: 'America/Los_Angeles',
    flag: '🇺🇸',
  },
  { id: 'sydney', city: 'Sydney', country: 'Australia', zone: 'Australia/Sydney', flag: '🇦🇺' },
] as const;

/** The instant at `hour:minute` IST on the IST calendar day that contains `now`. */
export function studioInstant(now: Date, hour: number, minute = 0) {
  const ist = new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000);
  return new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), hour, minute) -
      IST_OFFSET_MINUTES * 60_000,
  );
}

export function studioHour(now: Date) {
  const ist = new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000);
  return ist.getUTCHours() + ist.getUTCMinutes() / 60;
}

/** The next time the studio opens (Monday to Saturday at `openHour` IST) after `now`. */
export function nextStudioOpening(now: Date, openHour: number) {
  const first = studioInstant(now, openHour);
  for (let offset = 0; offset < 8; offset += 1) {
    // IST has no daylight saving, so whole days are exactly 24 hours apart.
    const candidate = new Date(first.getTime() + offset * 86_400_000);
    const weekday = new Date(candidate.getTime() + IST_OFFSET_MINUTES * 60_000).getUTCDay();
    if (weekday !== 0 && candidate.getTime() > now.getTime()) return candidate;
  }
  return first;
}

export function isStudioOpen(now: Date, openHour: number, closeHour: number) {
  const ist = new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000);
  const hour = studioHour(now);
  // Open Monday to Saturday.
  return ist.getUTCDay() !== 0 && hour >= openHour && hour < closeHour;
}

export function formatTime(date: Date, zone: string, locale?: string) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

/** Weekday name in a zone, for "Tue" labels when a slot falls on another day. */
export function formatWeekday(date: Date, zone: string, locale?: string) {
  return new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: 'short' }).format(date);
}

/** Calendar day (YYYY-MM-DD) of an instant in a zone. */
export function zoneDay(date: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * An IST time window (for example 6–9 AM) expressed in another zone, with a day note when
 * the local window starts on a different calendar day than in Chennai.
 */
export function studioWindowInZone(
  now: Date,
  zone: string,
  fromHour: number,
  toHour: number,
  locale?: string,
) {
  const start = studioInstant(now, fromHour);
  const end = studioInstant(now, toHour >= 24 ? 23 : toHour, toHour >= 24 ? 59 : 0);
  const sameDay = zoneDay(start, zone) === zoneDay(start, STUDIO_ZONE);
  const dayNote = sameDay
    ? ''
    : zoneDay(start, zone) < zoneDay(start, STUDIO_ZONE)
      ? ' (previous day)'
      : ' (next day)';
  return `${formatTime(start, zone, locale)} – ${formatTime(end, zone, locale)}${dayNote}`;
}

/** The visitor's IANA zone, or the studio's when the browser does not say. */
export function visitorZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || STUDIO_ZONE;
  } catch {
    return STUDIO_ZONE;
  }
}

export function isStudioZone(zone: string) {
  return zone === STUDIO_ZONE || zone === 'Asia/Calcutta';
}

/** "London" from "Europe/London"; India shows "India". */
export function zoneCity(zone: string) {
  if (isStudioZone(zone)) return 'India';
  const known = CLIENT_CITIES.find((city) => city.zone === zone);
  if (known) return known.city;
  return zone.split('/').pop()!.replace(/_/g, ' ');
}

/** A session time for an online client: their time first, studio time when it differs. */
export function dualTime(iso: string, zone: string, locale?: string) {
  const date = new Date(iso);
  const local = formatTime(date, zone, locale);
  if (isStudioZone(zone)) return { local, studio: null as string | null };
  const studio = `${formatTime(date, STUDIO_ZONE, locale)} IST`;
  const dayDiffers = zoneDay(date, zone) !== zoneDay(date, STUDIO_ZONE);
  return {
    local,
    studio: dayDiffers ? `${formatWeekday(date, STUDIO_ZONE, locale)} ${studio}` : studio,
  };
}
