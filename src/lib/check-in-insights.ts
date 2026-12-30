import type { CheckInJournal } from './daily-check-in';
import { checkInAlerts, type RegisterRow } from './check-in-register';
import { addDays, studioToday } from './studio-operations';
import type { CheckInView } from './types';

export const INSIGHT_WINDOWS = [7, 14, 30] as const;
export type InsightWindowDays = (typeof INSIGHT_WINDOWS)[number];

/** Descriptive afternoon cutoff used only to summarize late caffeine timing. */
export const LATE_CAFFEINE_MINUTES = 15 * 60;

/** Workspace check-in query cap (`workspaceData` uses `take: 100`). */
export const CHECK_IN_LOADED_CAP = 100;

/** Minimum entries required in each bucket before comparing averages or windows. */
export const MIN_COMPARISON_SAMPLES = 2;

export const SLEEP_PAIRING_THRESHOLD_HOURS = 7;

export type MetricAverage = {
  average: number | null;
  count: number;
  total: number;
  min: number | null;
  max: number | null;
};

export type MetricDelta = {
  value: number | null;
  previousAverage: number | null;
  previousCount: number;
};

export type LifestyleMetricId = 'sunlight' | 'stress' | 'alcohol' | 'caffeine' | 'hydrated';

export type LifestyleRate = {
  id: LifestyleMetricId;
  label: string;
  yesCount: number;
  noCount: number;
  answered: number;
  skipped: number;
  /** Percentage of answered check-ins that were "yes", or null when none were answered. */
  ratePct: number | null;
  /** Optional descriptive detail computed from answered follow-ups only. */
  detail: string | null;
};

export type DailyWellnessPoint = {
  date: string;
  count: number;
  uniqueTrainees: number;
  energy: number | null;
  soreness: number | null;
  sleepHours: number | null;
  effort: number | null;
  alertCount: number;
};

export type BodyweightTrend = {
  latestKg: number | null;
  earliestKg: number | null;
  changeKg: number | null;
  count: number;
};

export type SleepEnergyPairing = {
  thresholdHours: number;
  highSleepEnergy: number | null;
  highSleepCount: number;
  lowSleepEnergy: number | null;
  lowSleepCount: number;
};

export type CheckInInsights = {
  days: InsightWindowDays;
  windowStart: string;
  windowEnd: string;
  previousWindowStart: string;
  previousWindowEnd: string;
  rawCount: number;
  totalCheckIns: number;
  previousCheckIns: number;
  activeDays: number;
  uniqueReporters: number;
  flaggedCount: number;
  checkedInToday: boolean;
  truncated: boolean;
  energy: MetricAverage;
  soreness: MetricAverage;
  sleepHours: MetricAverage;
  effort: MetricAverage;
  deltas: {
    energy: MetricDelta;
    soreness: MetricDelta;
    sleepHours: MetricDelta;
    effort: MetricDelta;
  };
  bodyweight: BodyweightTrend;
  lifestyle: LifestyleRate[];
  sleepEnergyPairing: SleepEnergyPairing | null;
  daily: DailyWellnessPoint[];
  latestEntries: CheckInView[];
};

export type RecurringSignal = {
  signal: string;
  count: number;
  total: number;
};

export type TraineePattern = {
  userId: string;
  name: string;
  totalCheckIns: number;
  flaggedCheckIns: number;
  recurringSignals: RecurringSignal[];
  energyDrop: number | null;
  latestCreatedAt: string;
  latestDate: string;
};

export type RegisterFilter = 'all' | 'flagged' | 'checkedIn' | 'missing';
export type RegisterSort = 'name' | 'attention' | 'lowestEnergy' | 'highestSoreness' | 'latest';

export type DayCohortMetrics = {
  responseRatePct: number | null;
  energy: MetricAverage;
  soreness: MetricAverage;
  sleepHours: MetricAverage;
};

export type AuthorizationScope = {
  allowedUserIds?: Iterable<string>;
  assignedSinceByUserId?: Record<string, string | null | undefined>;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

function validTime(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : parsed;
}

function clockToMinutes(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function averageOf(values: number[], total: number): MetricAverage {
  if (!values.length) return { average: null, count: 0, total, min: null, max: null };
  const sum = values.reduce((acc, value) => acc + value, 0);
  return {
    average: round1(sum / values.length),
    count: values.length,
    total,
    min: round1(Math.min(...values)),
    max: round1(Math.max(...values)),
  };
}

function deltaOf(current: MetricAverage, previous: MetricAverage): MetricDelta {
  if (
    current.average === null ||
    previous.average === null ||
    current.count < MIN_COMPARISON_SAMPLES ||
    previous.count < MIN_COMPARISON_SAMPLES
  ) {
    return { value: null, previousAverage: previous.average, previousCount: previous.count };
  }
  return {
    value: round1(current.average - previous.average),
    previousAverage: previous.average,
    previousCount: previous.count,
  };
}

/**
 * Defense-in-depth scope filter so client-side insights never mix another member's entries
 * or pre-assignment reports for a coached trainee.
 */
export function filterAuthorizedCheckIns(
  checkIns: CheckInView[],
  scope: AuthorizationScope = {},
): CheckInView[] {
  const allowed = scope.allowedUserIds ? new Set(scope.allowedUserIds) : null;
  const sinceMap = scope.assignedSinceByUserId;
  return checkIns.filter((entry) => {
    const createdAtMs = validTime(entry.createdAt);
    if (createdAtMs === null) return false;
    if (allowed && !allowed.has(entry.userId)) return false;
    if (sinceMap && Object.prototype.hasOwnProperty.call(sinceMap, entry.userId)) {
      const assignedAtMs = validTime(sinceMap[entry.userId]);
      if (assignedAtMs !== null && createdAtMs < assignedAtMs) return false;
    }
    return true;
  });
}

/**
 * Keeps the newest entry per `(userId, studioDay)` so legacy duplicate submissions cannot
 * double-count averages or habit rates.
 */
export function dedupeLatestPerStudioDay(checkIns: CheckInView[]): CheckInView[] {
  const byUserDay = new Map<string, CheckInView>();
  const sorted = [...checkIns].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const entry of sorted) {
    const day = studioToday(new Date(entry.createdAt));
    const key = `${entry.userId}:${day}`;
    if (!byUserDay.has(key)) byUserDay.set(key, entry);
  }
  return [...byUserDay.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function computeLifestyleRates(entries: CheckInView[]): LifestyleRate[] {
  const total = entries.length;
  const countFlag = (key: LifestyleMetricId, label: string, detail: string | null) => {
    let yesCount = 0;
    let noCount = 0;
    for (const entry of entries) {
      const value = entry.journal?.[key];
      if (value === true) yesCount += 1;
      else if (value === false) noCount += 1;
    }
    const answered = yesCount + noCount;
    const skipped = total - answered;
    return {
      id: key,
      label,
      yesCount,
      noCount,
      answered,
      skipped,
      ratePct: answered ? Math.round((yesCount / answered) * 100) : null,
      detail,
    };
  };

  const sunlightMinutes = entries
    .filter((entry) => entry.journal?.sunlight === true && entry.journal.sunlightMinutes !== null)
    .map((entry) => entry.journal!.sunlightMinutes!);
  const sunlightDetail = sunlightMinutes.length
    ? `Avg ${round1(sunlightMinutes.reduce((a, b) => a + b, 0) / sunlightMinutes.length)} min on yes days`
    : null;

  const alcoholDrinks = entries
    .filter((entry) => entry.journal?.alcohol === true && entry.journal.alcoholDrinks !== null)
    .map((entry) => entry.journal!.alcoholDrinks!);
  const alcoholDetail = alcoholDrinks.length
    ? `Avg ${round1(alcoholDrinks.reduce((a, b) => a + b, 0) / alcoholDrinks.length)} drinks on yes days`
    : null;

  const caffeineTimed = entries
    .filter((entry) => entry.journal?.caffeine === true && entry.journal.caffeineLastAt !== null)
    .map((entry) => clockToMinutes(entry.journal!.caffeineLastAt!))
    .filter((minutes): minutes is number => minutes !== null);
  const lateCaffeine = caffeineTimed.filter((minutes) => minutes >= LATE_CAFFEINE_MINUTES).length;
  const caffeineDetail = caffeineTimed.length
    ? `${lateCaffeine} of ${caffeineTimed.length} timed logs at/after 15:00`
    : null;

  return [
    countFlag('sunlight', 'Morning sunlight', sunlightDetail),
    countFlag('stress', 'Stress reported', null),
    countFlag('alcohol', 'Alcohol reported', alcoholDetail),
    countFlag('caffeine', 'Caffeine reported', caffeineDetail),
    countFlag('hydrated', 'Hydrated sufficiently', null),
  ];
}

function computeBodyweightTrend(entries: CheckInView[]): BodyweightTrend {
  const weighed = entries
    .filter((entry) => entry.bodyweightKg !== null && Number.isFinite(entry.bodyweightKg))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  if (!weighed.length) return { latestKg: null, earliestKg: null, changeKg: null, count: 0 };
  const earliestKg = round1(weighed[0].bodyweightKg!);
  const latestKg = round1(weighed[weighed.length - 1].bodyweightKg!);
  return {
    earliestKg,
    latestKg,
    changeKg: weighed.length >= MIN_COMPARISON_SAMPLES ? round1(latestKg - earliestKg) : null,
    count: weighed.length,
  };
}

function computeSleepEnergyPairing(entries: CheckInView[]): SleepEnergyPairing | null {
  const low: number[] = [];
  const high: number[] = [];
  for (const entry of entries) {
    if (entry.sleepHours === null || !Number.isFinite(entry.sleepHours)) continue;
    if (entry.sleepHours >= SLEEP_PAIRING_THRESHOLD_HOURS) high.push(entry.energy);
    else low.push(entry.energy);
  }
  if (low.length < MIN_COMPARISON_SAMPLES || high.length < MIN_COMPARISON_SAMPLES) return null;
  return {
    thresholdHours: SLEEP_PAIRING_THRESHOLD_HOURS,
    highSleepEnergy: round1(high.reduce((a, b) => a + b, 0) / high.length),
    highSleepCount: high.length,
    lowSleepEnergy: round1(low.reduce((a, b) => a + b, 0) / low.length),
    lowSleepCount: low.length,
  };
}

function metricSet(entries: CheckInView[]) {
  const total = entries.length;
  const energy = averageOf(
    entries.map((entry) => entry.energy),
    total,
  );
  const soreness = averageOf(
    entries.map((entry) => entry.soreness),
    total,
  );
  const sleepHours = averageOf(
    entries
      .map((entry) => entry.sleepHours)
      .filter((value): value is number => value !== null && Number.isFinite(value)),
    total,
  );
  const effort = averageOf(
    entries
      .map((entry) => entry.effort)
      .filter((value): value is number => value !== null && Number.isFinite(value)),
    total,
  );
  return { energy, soreness, sleepHours, effort };
}

/**
 * Computes transparent, self-reported wellness insights over a studio-day window
 * (Asia/Kolkata), keeping skipped answers excluded from every denominator.
 */
export function computeCheckInInsights(
  checkIns: CheckInView[],
  options: AuthorizationScope & {
    days: InsightWindowDays;
    now?: Date;
    loadedCap?: number;
  },
): CheckInInsights {
  const { days, now = new Date(), loadedCap = CHECK_IN_LOADED_CAP } = options;
  const windowEnd = studioToday(now);
  const windowStart = addDays(windowEnd, -(days - 1));
  const previousWindowEnd = addDays(windowStart, -1);
  const previousWindowStart = addDays(previousWindowEnd, -(days - 1));

  const authorized = filterAuthorizedCheckIns(checkIns, options);
  const deduped = dedupeLatestPerStudioDay(authorized);

  const inWindow = (entry: CheckInView, start: string, end: string) => {
    const day = studioToday(new Date(entry.createdAt));
    return day >= start && day <= end;
  };

  const rawInWindow = authorized.filter((entry) => inWindow(entry, windowStart, windowEnd));
  const current = deduped.filter((entry) => inWindow(entry, windowStart, windowEnd));
  const previous = deduped.filter((entry) =>
    inWindow(entry, previousWindowStart, previousWindowEnd),
  );

  const currentMetrics = metricSet(current);
  const previousMetrics = metricSet(previous);

  const byDay = new Map<string, CheckInView[]>();
  for (const entry of current) {
    const day = studioToday(new Date(entry.createdAt));
    const list = byDay.get(day);
    if (list) list.push(entry);
    else byDay.set(day, [entry]);
  }

  const daily: DailyWellnessPoint[] = Array.from({ length: days }, (_, index) => {
    const date = addDays(windowStart, index);
    const items = byDay.get(date) ?? [];
    const dayMetrics = metricSet(items);
    return {
      date,
      count: items.length,
      uniqueTrainees: new Set(items.map((item) => item.userId)).size,
      energy: dayMetrics.energy.average,
      soreness: dayMetrics.soreness.average,
      sleepHours: dayMetrics.sleepHours.average,
      effort: dayMetrics.effort.average,
      alertCount: items.filter((item) => checkInAlerts(item).length > 0).length,
    };
  });

  const flaggedCount = current.filter((entry) => checkInAlerts(entry).length > 0).length;

  return {
    days,
    windowStart,
    windowEnd,
    previousWindowStart,
    previousWindowEnd,
    rawCount: rawInWindow.length,
    totalCheckIns: current.length,
    previousCheckIns: previous.length,
    activeDays: daily.filter((point) => point.count > 0).length,
    uniqueReporters: new Set(current.map((entry) => entry.userId)).size,
    flaggedCount,
    checkedInToday: current.some((entry) => studioToday(new Date(entry.createdAt)) === windowEnd),
    truncated: checkIns.length >= loadedCap,
    ...currentMetrics,
    deltas: {
      energy: deltaOf(currentMetrics.energy, previousMetrics.energy),
      soreness: deltaOf(currentMetrics.soreness, previousMetrics.soreness),
      sleepHours: deltaOf(currentMetrics.sleepHours, previousMetrics.sleepHours),
      effort: deltaOf(currentMetrics.effort, previousMetrics.effort),
    },
    bodyweight: computeBodyweightTrend(current),
    lifestyle: computeLifestyleRates(current),
    sleepEnergyPairing: computeSleepEnergyPairing(current),
    daily,
    latestEntries: current.slice(0, 6),
  };
}

/**
 * Finds trainees with recurring self-reported signals (2+ occurrences in the window) or a
 * meaningful energy dip (-1.0 or worse vs the prior equal window with 2+ logs each).
 */
export function findRecurringPatterns(
  checkIns: CheckInView[],
  trainees: { id: string; name: string }[],
  options: Pick<AuthorizationScope, 'assignedSinceByUserId'> & {
    days: InsightWindowDays;
    now?: Date;
  },
): TraineePattern[] {
  const { days, now = new Date(), assignedSinceByUserId } = options;
  const windowEnd = studioToday(now);
  const windowStart = addDays(windowEnd, -(days - 1));
  const previousWindowEnd = addDays(windowStart, -1);
  const previousWindowStart = addDays(previousWindowEnd, -(days - 1));

  const authorized = filterAuthorizedCheckIns(checkIns, {
    allowedUserIds: trainees.map((trainee) => trainee.id),
    assignedSinceByUserId,
  });
  const deduped = dedupeLatestPerStudioDay(authorized);

  const patterns: TraineePattern[] = [];
  for (const trainee of trainees) {
    const mine = deduped.filter((entry) => entry.userId === trainee.id);
    const current = mine.filter((entry) => {
      const day = studioToday(new Date(entry.createdAt));
      return day >= windowStart && day <= windowEnd;
    });
    if (!current.length) continue;

    const previous = mine.filter((entry) => {
      const day = studioToday(new Date(entry.createdAt));
      return day >= previousWindowStart && day <= previousWindowEnd;
    });

    const signalCounts = new Map<string, number>();
    let flaggedCheckIns = 0;
    for (const entry of current) {
      const alerts = checkInAlerts(entry);
      if (alerts.length) flaggedCheckIns += 1;
      const seen = new Set<string>();
      for (const alert of alerts) {
        const label =
          alert.column === 'Energy'
            ? 'Low energy'
            : alert.column === 'Soreness'
              ? 'High soreness'
              : alert.column === 'Hydrated'
                ? 'Not hydrated'
                : alert.column;
        if (!seen.has(label)) {
          seen.add(label);
          signalCounts.set(label, (signalCounts.get(label) ?? 0) + 1);
        }
      }
    }

    const recurringSignals = [...signalCounts.entries()]
      .filter(([, count]) => count >= MIN_COMPARISON_SAMPLES)
      .map(([signal, count]) => ({ signal, count, total: current.length }))
      .sort((a, b) => b.count - a.count || a.signal.localeCompare(b.signal));

    const energyDelta = deltaOf(metricSet(current).energy, metricSet(previous).energy).value;
    const energyDrop = energyDelta !== null && energyDelta <= -1 ? energyDelta : null;

    if (!recurringSignals.length && energyDrop === null) continue;
    const latest = current[0];
    patterns.push({
      userId: trainee.id,
      name: trainee.name,
      totalCheckIns: current.length,
      flaggedCheckIns,
      recurringSignals,
      energyDrop,
      latestCreatedAt: latest.createdAt,
      latestDate: studioToday(new Date(latest.createdAt)),
    });
  }

  return patterns.sort(
    (a, b) =>
      b.recurringSignals.length - a.recurringSignals.length ||
      b.flaggedCheckIns - a.flaggedCheckIns ||
      (a.energyDrop ?? 0) - (b.energyDrop ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

/** Counts the 7 core optional check-in questions answered (skipped stay null). */
export function countAnsweredOptional({
  sleepHours,
  effort,
  journal,
}: {
  sleepHours: number | null;
  effort: number | null;
  journal: CheckInJournal;
}) {
  const answers = [
    sleepHours !== null,
    effort !== null,
    journal.sunlight !== null,
    journal.stress !== null,
    journal.alcohol !== null,
    journal.caffeine !== null,
    journal.hydrated !== null,
  ];
  return { answered: answers.filter(Boolean).length, total: answers.length };
}

/** Formats a signed change using a real minus sign ("+0.4", "−0.5", "0.0"). */
export function formatSignedDelta(value: number, unit = ''): string {
  const rounded = round1(value);
  if (rounded === 0) return `0.0${unit}`;
  const formatted = Math.abs(rounded).toFixed(1);
  return `${rounded > 0 ? '+' : '−'}${formatted}${unit}`;
}

/** Same-day averages across register rows, excluding skipped and missing entries. */
export function computeDayCohortMetrics(rows: RegisterRow[]): DayCohortMetrics {
  const entries = rows
    .map((row) => row.checkIns[0])
    .filter((entry): entry is CheckInView => !!entry);
  const metrics = metricSet(entries);
  return {
    responseRatePct: rows.length ? Math.round((entries.length / rows.length) * 100) : null,
    energy: metrics.energy,
    soreness: metrics.soreness,
    sleepHours: metrics.sleepHours,
  };
}

/** Filters and sorts coach register rows without mutating the source array. */
export function filterAndSortRegisterRows(
  rows: RegisterRow[],
  options: { query: string; status: RegisterFilter; sort: RegisterSort },
): RegisterRow[] {
  const needle = options.query.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (needle && !row.name.toLowerCase().includes(needle)) return false;
    const entry = row.checkIns[0];
    if (options.status === 'checkedIn') return Boolean(entry);
    if (options.status === 'missing') return !entry;
    if (options.status === 'flagged') return checkInAlerts(entry).length > 0;
    return true;
  });

  const byName = (a: RegisterRow, b: RegisterRow) => a.name.localeCompare(b.name);
  return [...filtered].sort((a, b) => {
    const entryA = a.checkIns[0];
    const entryB = b.checkIns[0];
    if (options.sort === 'attention') {
      return checkInAlerts(entryB).length - checkInAlerts(entryA).length || byName(a, b);
    }
    if (options.sort === 'lowestEnergy') {
      return (
        (entryA?.energy ?? Number.POSITIVE_INFINITY) -
          (entryB?.energy ?? Number.POSITIVE_INFINITY) || byName(a, b)
      );
    }
    if (options.sort === 'highestSoreness') {
      return (
        (entryB?.soreness ?? Number.NEGATIVE_INFINITY) -
          (entryA?.soreness ?? Number.NEGATIVE_INFINITY) || byName(a, b)
      );
    }
    if (options.sort === 'latest') {
      return (
        (validTime(entryB?.createdAt) ?? 0) - (validTime(entryA?.createdAt) ?? 0) || byName(a, b)
      );
    }
    return byName(a, b);
  });
}

/** True when a caffeine "HH:MM" timestamp is at or after the descriptive 15:00 cutoff. */
export function isLateCaffeineTime(time: string | null | undefined): boolean {
  if (!time) return false;
  const minutes = clockToMinutes(time);
  return minutes !== null && minutes >= LATE_CAFFEINE_MINUTES;
}
