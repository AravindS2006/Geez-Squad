import { z } from 'zod';
import { checkInAlerts } from './check-in-register';
import { MOBILITY_TESTS, type MobilityScores } from './studio-floor';
import { addDays, studioToday } from './studio-operations';
import type { CheckInView } from './types';

export const TASK_PRIORITIES = ['high', 'normal', 'low'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 3,
  normal: 2,
  low: 1,
};

/** How far back daily history can be queried, in studio days (IST). */
export const TASK_HISTORY_DAYS = 90;
/** Number of studio days returned in one history timeline window. */
export const TASK_HISTORY_WINDOW = 30;
/** Maximum days ahead a coach can schedule a follow-up due date. */
export const TASK_MAX_FUTURE_DAYS = 365;
/** Maximum open tasks allowed per coach in a studio. */
export const TASK_MAX_OPEN_PER_COACH = 500;
/** Check-in alert recency window for automatic follow-up suggestions. */
export const SUGGESTION_CHECKIN_MS = 48 * 3_600_000;
/** Minimum days since assignment before suggesting an activity touch-base. */
export const SUGGESTION_ACTIVITY_DAYS = 7;
/** Days before suggesting a new mobility screen since assignment or last screen. */
export const SUGGESTION_MOBILITY_INITIAL_DAYS = 14;
export const SUGGESTION_MOBILITY_STALE_DAYS = 30;

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

export function taskHistoryDate(value: string | null, now = new Date()): string | null {
  const today = studioToday(now);
  const date = value || today;
  if (!isValidIsoDate(date)) return null;
  if (date > today || date < addDays(today, -TASK_HISTORY_DAYS)) return null;
  return date;
}

export function normalizePriority(value: string): TaskPriority {
  return value === 'high' || value === 'low' ? value : 'normal';
}

export function isoDayDiff(fromDate: string, toDate: string): number {
  return Math.round(
    (Date.parse(`${toDate}T12:00:00Z`) - Date.parse(`${fromDate}T12:00:00Z`)) / 86_400_000,
  );
}

const entityIdSchema = z.string().trim().min(1).max(100);
export const taskIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Choose a valid task ID.');
const titleSchema = z
  .string()
  .trim()
  .min(2, 'Enter a short follow-up title.')
  .max(160, 'Keep the title under 160 characters.');
const dueOnSchema = z.string().refine(isValidIsoDate, 'Choose a valid due date.');
const prioritySchema = z.enum(TASK_PRIORITIES);

export const coachTaskCommandSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('create'),
      studioId: entityIdSchema.optional(),
      id: taskIdSchema.optional(),
      userId: entityIdSchema,
      title: titleSchema,
      dueOn: dueOnSchema,
      priority: prioritySchema.default('normal'),
    })
    .strict(),
  z
    .object({
      action: z.literal('update'),
      studioId: entityIdSchema.optional(),
      id: taskIdSchema,
      title: titleSchema.optional(),
      dueOn: dueOnSchema.optional(),
      priority: prioritySchema.optional(),
    })
    .strict()
    .refine(
      (value) =>
        value.title !== undefined || value.dueOn !== undefined || value.priority !== undefined,
      'Choose a task detail to update.',
    ),
  z
    .object({
      action: z.literal('complete'),
      studioId: entityIdSchema.optional(),
      id: taskIdSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal('reopen'),
      studioId: entityIdSchema.optional(),
      id: taskIdSchema,
    })
    .strict(),
]);

export type CoachTaskCommand = z.infer<typeof coachTaskCommandSchema>;

export type CoachTaskClient = {
  id: string;
  name: string;
  assignedAt: string;
  assignedOn: string;
};

export type CoachTaskView = {
  id: string;
  userId: string;
  userName: string;
  title: string;
  dueOn: string;
  priority: TaskPriority;
  completedAt: string | null;
  createdAt: string;
};

export type SuggestionSource = 'check-in' | 'mobility' | 'plan' | 'activity';

export type TaskSuggestion = {
  key: string;
  userId: string;
  userName: string;
  title: string;
  dueOn: string;
  priority: TaskPriority;
  source: SuggestionSource;
  evidence: string;
  alreadyAdded: boolean;
};

export type DailyHistoryBucket = {
  date: string;
  completed: CoachTaskView[];
  dueOpen: CoachTaskView[];
};

export type CoachTasksResponse = {
  today: string;
  date: string;
  studioId: string;
  clients: CoachTaskClient[];
  openTasks: CoachTaskView[];
  completedTasks: CoachTaskView[];
  history: DailyHistoryBucket[];
  suggestions: TaskSuggestion[];
};

/**
 * Verifies a task belongs strictly to the active studio, coach, trainee, and current
 * primary assignment window (both created at/after assignedAt and due on/after assignedOn).
 */
export function isTaskInAssignmentWindow(
  task: {
    studioId: string;
    coachId: string;
    userId: string;
    dueOn: string;
    createdAt: string | Date;
  },
  scope: {
    studioId: string;
    coachId: string;
    userId: string;
    assignedAt: string | Date;
  },
): boolean {
  if (
    task.studioId !== scope.studioId ||
    task.coachId !== scope.coachId ||
    task.userId !== scope.userId
  )
    return false;
  const assignedMs =
    scope.assignedAt instanceof Date ? scope.assignedAt.getTime() : Date.parse(scope.assignedAt);
  const createdMs =
    task.createdAt instanceof Date ? task.createdAt.getTime() : Date.parse(task.createdAt);
  if (Number.isNaN(assignedMs) || Number.isNaN(createdMs)) return false;
  const assignedOn = studioToday(new Date(assignedMs));
  return createdMs >= assignedMs && task.dueOn >= assignedOn;
}

export function validateTaskDueOn(dueOn: string, assignedOn: string, today: string): string | null {
  if (!isValidIsoDate(dueOn)) return 'Choose a valid due date.';
  if (dueOn < assignedOn) return 'Choose a due date on or after the assignment date.';
  if (dueOn > addDays(today, TASK_MAX_FUTURE_DAYS))
    return 'Choose a due date within the next year.';
  return null;
}

export function compareOpenTasks(a: CoachTaskView, b: CoachTaskView): number {
  return (
    a.dueOn.localeCompare(b.dueOn) ||
    PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] ||
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    a.id.localeCompare(b.id)
  );
}

export function compareCompletedTasks(a: CoachTaskView, b: CoachTaskView): number {
  const aMs = a.completedAt ? Date.parse(a.completedAt) : 0;
  const bMs = b.completedAt ? Date.parse(b.completedAt) : 0;
  return bMs - aMs || b.id.localeCompare(a.id);
}

/**
 * Groups tasks by studio day (IST) for the daily history view: tasks completed on each day
 * and still-open tasks due on each day. Days without activity are omitted except `anchorDate`
 * so the selected day always renders explicitly.
 */
export function buildDailyHistory(
  openTasks: CoachTaskView[],
  completedTasks: CoachTaskView[],
  anchorDate: string,
  windowDays = TASK_HISTORY_WINDOW,
): DailyHistoryBucket[] {
  const startDate = addDays(anchorDate, -(windowDays - 1));
  const completedByDay = new Map<string, CoachTaskView[]>();
  const dueOpenByDay = new Map<string, CoachTaskView[]>();
  for (const task of completedTasks) {
    if (!task.completedAt) continue;
    const day = studioToday(new Date(task.completedAt));
    if (day < startDate || day > anchorDate) continue;
    const list = completedByDay.get(day) ?? [];
    list.push(task);
    completedByDay.set(day, list);
  }
  for (const task of openTasks) {
    if (task.completedAt) continue;
    if (task.dueOn < startDate || task.dueOn > anchorDate) continue;
    const list = dueOpenByDay.get(task.dueOn) ?? [];
    list.push(task);
    dueOpenByDay.set(task.dueOn, list);
  }
  const days = new Set<string>([anchorDate, ...completedByDay.keys(), ...dueOpenByDay.keys()]);
  return [...days]
    .sort((a, b) => b.localeCompare(a))
    .map((date) => ({
      date,
      completed: (completedByDay.get(date) ?? []).sort(compareCompletedTasks),
      dueOpen: (dueOpenByDay.get(date) ?? []).sort(compareOpenTasks),
    }));
}

export type SuggestionSourceClient = {
  userId: string;
  name: string;
  assignedAt: string;
  assignedOn: string;
  hasPlan: boolean;
  latestCheckIn: CheckInView | null;
  lastWorkoutSetAt: string | null;
  lastFloorSessionAt: string | null;
  latestMobility: {
    id: string;
    assessedOn: string;
    scores: MobilityScores | null;
  } | null;
};

function taskKey(userId: string, title: string): string {
  return `${userId}:${title.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

function clampTitle(title: string): string {
  const trimmed = title.trim().replace(/\s+/g, ' ');
  return trimmed.length <= 160 ? trimmed : `${trimmed.slice(0, 157)}…`;
}

/**
 * Produces evidence-backed follow-up suggestions strictly from records dated on or after each
 * trainee's current primary assignment. Missing logs never imply missed sessions or failure.
 */
export function buildTaskSuggestions(
  clients: SuggestionSourceClient[],
  existingTasks: CoachTaskView[],
  now = new Date(),
): TaskSuggestion[] {
  const nowMs = now.getTime();
  const today = studioToday(now);
  const existingKeys = new Set<string>();
  for (const task of existingTasks) {
    if (!task.completedAt) {
      existingKeys.add(taskKey(task.userId, task.title));
      continue;
    }
    if (studioToday(new Date(task.completedAt)) === today) {
      existingKeys.add(taskKey(task.userId, task.title));
    }
  }
  const suggestions: TaskSuggestion[] = [];
  const push = (item: Omit<TaskSuggestion, 'alreadyAdded'>) => {
    const title = clampTitle(item.title);
    suggestions.push({
      ...item,
      title,
      alreadyAdded: existingKeys.has(taskKey(item.userId, title)),
    });
  };
  for (const client of clients) {
    const assignedMs = Date.parse(client.assignedAt);
    if (Number.isNaN(assignedMs) || assignedMs > nowMs) continue;
    const daysAssigned = isoDayDiff(client.assignedOn, today);

    // 1. Recent self-reported check-in alerts (strictly since assignment).
    const checkIn = client.latestCheckIn;
    if (checkIn) {
      const checkInMs = Date.parse(checkIn.createdAt);
      if (
        !Number.isNaN(checkInMs) &&
        checkInMs >= assignedMs &&
        checkInMs <= nowMs &&
        nowMs - checkInMs <= SUGGESTION_CHECKIN_MS
      ) {
        const alerts = checkInAlerts(checkIn);
        if (alerts.length) {
          const checkInDay = studioToday(new Date(checkInMs));
          const urgent = checkIn.energy <= 2 || checkIn.soreness >= 4;
          const title =
            alerts.length === 1
              ? `Follow up with ${client.name}: ${alerts[0].label}`
              : `Check recovery with ${client.name}`;
          push({
            key: `${client.userId}:checkin:${checkIn.id}`,
            userId: client.userId,
            userName: client.name,
            title,
            dueOn: today,
            priority: urgent ? 'high' : 'normal',
            source: 'check-in',
            evidence: `Self-reported check-in on ${checkInDay}: ${alerts.map((a) => a.label).join(' · ')}.`,
          });
        }
      }
    }

    // 2. Pain reported (score 0) or due mobility screen (strictly since assignment).
    const mobility =
      client.latestMobility &&
      client.latestMobility.assessedOn >= client.assignedOn &&
      client.latestMobility.assessedOn <= today
        ? client.latestMobility
        : null;
    const painTests = mobility?.scores
      ? MOBILITY_TESTS.filter((test) => mobility.scores![test.id] === 0)
      : [];
    if (mobility && painTests.length) {
      push({
        key: `${client.userId}:mobility-pain:${mobility.id}`,
        userId: client.userId,
        userName: client.name,
        title: `Review mobility screen pain with ${client.name}`,
        dueOn: today,
        priority: 'high',
        source: 'mobility',
        evidence: `Mobility screen on ${mobility.assessedOn}: pain reported (0/3) in ${painTests.map((t) => t.name).join(', ')}. Review before loading; refer out if needed.`,
      });
    } else if (
      (mobility && isoDayDiff(mobility.assessedOn, today) >= SUGGESTION_MOBILITY_STALE_DAYS) ||
      (!mobility && daysAssigned >= SUGGESTION_MOBILITY_INITIAL_DAYS)
    ) {
      push({
        key: `${client.userId}:mobility-due:${mobility?.assessedOn ?? client.assignedOn}`,
        userId: client.userId,
        userName: client.name,
        title: `Schedule a mobility screen with ${client.name}`,
        dueOn: addDays(today, 2),
        priority: 'low',
        source: 'mobility',
        evidence: mobility
          ? `Last mobility screen since assignment was on ${mobility.assessedOn}.`
          : `No mobility screen recorded since assignment on ${client.assignedOn}.`,
      });
    }

    // 3. No active workout plan in this studio.
    if (!client.hasPlan) {
      push({
        key: `${client.userId}:plan`,
        userId: client.userId,
        userName: client.name,
        title: `Assign a workout plan to ${client.name}`,
        dueOn: today,
        priority: 'normal',
        source: 'plan',
        evidence: 'No active workout plan is assigned in this studio.',
      });
    }

    // 4. Activity touch-base only once the coach has at least 7 days of visible history.
    if (nowMs - assignedMs >= SUGGESTION_ACTIVITY_DAYS * 86_400_000) {
      const candidates = [client.lastWorkoutSetAt, client.lastFloorSessionAt]
        .filter((value): value is string => !!value)
        .map((value) => ({ iso: value, ms: Date.parse(value) }))
        .filter((item) => !Number.isNaN(item.ms) && item.ms >= assignedMs && item.ms <= nowMs)
        .sort((a, b) => b.ms - a.ms);
      const latest = candidates[0] ?? null;
      if (!latest || nowMs - latest.ms >= SUGGESTION_ACTIVITY_DAYS * 86_400_000) {
        const lastDay = latest ? studioToday(new Date(latest.ms)) : null;
        push({
          key: `${client.userId}:activity:${lastDay ?? client.assignedOn}`,
          userId: client.userId,
          userName: client.name,
          title: `Touch base with ${client.name}`,
          dueOn: today,
          priority: 'low',
          source: 'activity',
          evidence: lastDay
            ? `No logged sets or floor sessions since ${lastDay}. Absence of a log does not mean a missed session.`
            : `No logged sets or floor sessions since assignment on ${client.assignedOn}. Absence of a log does not mean a missed session.`,
        });
      }
    }
  }
  return suggestions.sort(
    (a, b) =>
      Number(a.alreadyAdded) - Number(b.alreadyAdded) ||
      PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] ||
      a.userName.localeCompare(b.userName) ||
      a.key.localeCompare(b.key),
  );
}
