/**
 * Seven-calendar-day phone activity trends. Missing values stay null and are
 * never treated as zero. When more than one source reports the same calendar
 * day, each metric takes the first recorded value in source order instead of
 * adding sources together, so a day is never double counted.
 */
export const HEALTH_TREND_DAYS = 7;

export type HealthTrendMetric = 'steps' | 'sleepMinutes' | 'activeKcal';

export type HealthTrendDay = {
  date: string;
  source?: string | null;
  steps?: number | null;
  sleepMinutes?: number | null;
  activeKcal?: number | null;
};

export type HealthTrendPoint = {
  date: string;
  steps: number | null;
  sleepMinutes: number | null;
  activeKcal: number | null;
};

export type HealthTrend = {
  start: string;
  end: string;
  points: HealthTrendPoint[];
};

const DAY_MS = 86400000;

function parseDate(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [year, month, day] = date.split('-').map(Number);
  const time = Date.UTC(year, month - 1, day);
  return isoDate(time) === date ? time : null;
}

function isoDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

function recorded(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function pickMetric(rows: HealthTrendDay[], metric: HealthTrendMetric): number | null {
  for (const row of rows) {
    const value = row[metric];
    if (recorded(value)) return value;
  }
  return null;
}

function sourceOrder(left: HealthTrendDay, right: HealthTrendDay): number {
  const a = left.source ?? '';
  const b = right.source ?? '';
  return a < b ? -1 : a > b ? 1 : 0;
}

export function healthTrend(days: readonly HealthTrendDay[], end?: string): HealthTrend {
  const dated = days
    .map((day) => ({ day, time: parseDate(day.date) }))
    .filter((entry): entry is { day: HealthTrendDay; time: number } => entry.time !== null);
  const now = new Date();
  const endTime =
    (end ? parseDate(end) : null) ??
    (dated.length
      ? Math.max(...dated.map((entry) => entry.time))
      : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startTime = endTime - (HEALTH_TREND_DAYS - 1) * DAY_MS;
  const byDate = new Map<string, HealthTrendDay[]>();
  for (const { day, time } of dated) {
    if (time < startTime || time > endTime) continue;
    const rows = byDate.get(day.date) ?? [];
    rows.push(day);
    byDate.set(day.date, rows);
  }
  const points: HealthTrendPoint[] = [];
  for (let index = 0; index < HEALTH_TREND_DAYS; index += 1) {
    const date = isoDate(startTime + index * DAY_MS);
    const rows = [...(byDate.get(date) ?? [])].sort(sourceOrder);
    points.push({
      date,
      steps: pickMetric(rows, 'steps'),
      sleepMinutes: pickMetric(rows, 'sleepMinutes'),
      activeKcal: pickMetric(rows, 'activeKcal'),
    });
  }
  return { start: isoDate(startTime), end: isoDate(endTime), points };
}

export function formatSteps(value: number | null | undefined): string {
  return value == null ? '—' : value.toLocaleString('en-IN');
}

export function formatSleepMinutes(value: number | null | undefined): string {
  if (value == null) return '—';
  return `${Math.floor(value / 60)}h ${value % 60}m`;
}

export function formatActiveKcal(value: number | null | undefined): string {
  return value == null ? '—' : String(value);
}
