import type { CheckInView, ClassView, ClientView, Plan, WorkspaceData } from './types';
import { checkInAlerts, type CheckInAlert } from './check-in-register';
import { coachingOverview, isUpcomingSession } from './coaching-insights';
import { journalSummary } from './daily-check-in';
import { nutritionTotals, type NutritionEntry, type NutritionProfile } from './nutrition';
import { summarizeWorkouts } from './progress-metrics';
import { compareSessions } from './session-timing';
import { studioToday } from './studio-operations';
import { zoneDay } from './studio-time';

export type TrackedMetric = {
  id: string;
  label: string;
  value: string;
  detail: string;
  unknown?: boolean;
  tone?: 'default' | 'lime' | 'warning' | 'danger';
};

export type SessionPrepGap = {
  id: string;
  kind: 'missing-plan' | 'missing-participants';
  session: ClassView;
  label: string;
  canManage: boolean;
};

export type CoachRosterRow = {
  person: ClientView;
  plan: Plan | null;
  checkIn: CheckInView | null;
  recentCheckIn: CheckInView | null;
  checkedInToday: boolean;
  alerts: CheckInAlert[];
  lastTrainingAt: string | null;
  /** Null when the trainee has no saved workout sets at all in this view. */
  completedSetsThisWeek: number | null;
  hasCoachNote: boolean;
  needsFollowUp: boolean;
  followUpReasons: string[];
  /** Objective gaps versus self-reported check-in alerts kept distinct. */
  hasAlert: boolean;
  journalLine: string;
};

export type CoachPrepItem = {
  id: string;
  kind: 'session-plan' | 'session-roster' | 'trainee-plan';
  title: string;
  detail: string;
  actionLabel: string;
  canManage: boolean;
  session?: ClassView;
  person?: ClientView;
};

export type CoachDailyView = {
  todayKey: string;
  studioDayKey: string;
  nextSession: ClassView | null;
  nextSessionPrepGaps: SessionPrepGap[];
  todaySessions: ClassView[];
  upcomingLater: ClassView[];
  roster: CoachRosterRow[];
  prepItems: CoachPrepItem[];
  followUps: CoachRosterRow[];
  metrics: TrackedMetric[];
  sessionPlanNames: Map<string, string>;
  hasClients: boolean;
};

export type MemberNextAction = {
  kind:
    | 'live-session'
    | 'today-session'
    | 'upcoming-session'
    | 'assigned-plan'
    | 'check-in'
    | 'practice';
  kicker: string;
  title: string;
  ctaLabel: string;
  session: ClassView | null;
  plan: Plan | null;
};

export type MemberDailyView = {
  todayKey: string;
  studioDayKey: string;
  nextAction: MemberNextAction;
  upcomingSessions: ClassView[];
  recentSessions: ClassView[];
  assignedPlan: Plan | null;
  latestCheckIn: CheckInView | null;
  checkedInToday: boolean;
  checkInJournalLine: string;
  hasOwnSets: boolean;
  ownSummary: ReturnType<typeof summarizeWorkouts>;
  metrics: TrackedMetric[];
};

export type TodayNutritionSummary = {
  date: string;
  entryCount: number;
  byCoachCount: number;
  shareWithCoach: boolean;
  calories: { value: number | null; target: number | null; known: number };
  protein: { value: number | null; target: number | null; known: number };
  waterMl: { value: number | null; target: number | null };
};

function canManageSession(session: ClassView) {
  return session.permissions?.canManage !== false;
}

function hasSessionPlan(session: ClassView) {
  return Boolean(session.planId || (session.workout && session.workout.length > 0));
}

function sessionParticipantCount(session: ClassView) {
  return session.participantCount ?? session.participants.length;
}

function sessionFallsOnDay(session: ClassView, dayKey: string, timeZone: string) {
  const start = new Date(session.startsAt);
  const end = new Date(Date.parse(session.startsAt) + session.duration * 60000);
  return zoneDay(start, timeZone) === dayKey || zoneDay(end, timeZone) === dayKey;
}

function sessionPrepGapsFor(session: ClassView): SessionPrepGap[] {
  if (!['scheduled', 'live'].includes(session.status)) return [];
  const gaps: SessionPrepGap[] = [];
  const manage = canManageSession(session);
  if (!hasSessionPlan(session)) {
    gaps.push({
      id: `session-plan:${session.id}`,
      kind: 'missing-plan',
      session,
      label: 'No workout plan attached',
      canManage: manage,
    });
  }
  if (session.status === 'scheduled' && sessionParticipantCount(session) === 0) {
    gaps.push({
      id: `session-roster:${session.id}`,
      kind: 'missing-participants',
      session,
      label: 'No trainees enrolled',
      canManage: manage,
    });
  }
  return gaps;
}

function checkInIsOnStudioDay(entry: CheckInView | null, studioDayKey: string) {
  return Boolean(entry && studioToday(new Date(entry.createdAt)) === studioDayKey);
}

/**
 * Pure coach Home view model composed solely from server-authorized WorkspaceData.
 * Missing check-ins and missing workout logs stay unknown instead of zero or failure.
 */
export function buildCoachDailyView(
  data: WorkspaceData,
  timeZone = 'UTC',
  now = Date.now(),
): CoachDailyView {
  const todayKey = zoneDay(new Date(now), timeZone);
  const studioDayKey = studioToday(new Date(now));
  const overview = coachingOverview(data, timeZone, now);
  const upcoming = data.classes
    .filter((item) => isUpcomingSession(item, now))
    .sort(compareSessions);
  const todaySessions = upcoming.filter(
    (item) => item.status === 'live' || sessionFallsOnDay(item, todayKey, timeZone),
  );
  const todayIds = new Set(todaySessions.map((item) => item.id));
  const upcomingLater = upcoming
    .filter((item) => !todayIds.has(item.id) && Date.parse(item.startsAt) <= now + 7 * 86400000)
    .slice(0, 4);
  const nextSession = upcoming[0] ?? null;
  const nextSessionPrepGaps = nextSession ? sessionPrepGapsFor(nextSession) : [];

  const sessionPlanNames = new Map<string, string>();
  for (const plan of data.plans) sessionPlanNames.set(plan.id, plan.name);

  const roster: CoachRosterRow[] = overview.trainees
    .map((insight) => {
      const alerts = checkInAlerts(insight.recentCheckIn);
      const checkedInToday = checkInIsOnStudioDay(insight.checkIn, studioDayKey);
      const reasons = [...alerts.map((alert) => alert.label)];
      for (const reason of insight.reasons) {
        if (!reason.endsWith('reported')) reasons.push(reason);
      }
      const traineeHasSets =
        Boolean(insight.lastTrainingAt) ||
        insight.completedSetsThisWeek > 0 ||
        data.workoutSets.some((set) => set.userId === insight.person.id);
      return {
        person: insight.person,
        plan: insight.plan,
        checkIn: insight.checkIn,
        recentCheckIn: insight.recentCheckIn,
        checkedInToday,
        alerts,
        lastTrainingAt: insight.lastTrainingAt,
        completedSetsThisWeek: traineeHasSets ? insight.completedSetsThisWeek : null,
        hasCoachNote: Boolean(insight.person.coachNote?.trim()),
        needsFollowUp: reasons.length > 0,
        followUpReasons: reasons,
        hasAlert: alerts.length > 0,
        journalLine: journalSummary(insight.recentCheckIn?.journal ?? insight.checkIn?.journal),
      };
    })
    .sort(
      (a, b) =>
        Number(b.hasAlert) - Number(a.hasAlert) ||
        b.alerts.length - a.alerts.length ||
        Number(b.needsFollowUp) - Number(a.needsFollowUp) ||
        b.followUpReasons.length - a.followUpReasons.length ||
        a.person.name.localeCompare(b.person.name),
    );

  const followUps = roster.filter((row) => row.needsFollowUp);

  const prepItems: CoachPrepItem[] = [];
  for (const session of [...todaySessions, ...upcomingLater.slice(0, 2)]) {
    for (const gap of sessionPrepGapsFor(session)) {
      prepItems.push({
        id: gap.id,
        kind: gap.kind === 'missing-plan' ? 'session-plan' : 'session-roster',
        title: session.title,
        detail: gap.label,
        actionLabel: gap.kind === 'missing-plan' ? 'Attach plan' : 'Add trainee',
        canManage: gap.canManage,
        session,
      });
    }
  }
  for (const row of roster) {
    if (!row.plan) {
      prepItems.push({
        id: `trainee-plan:${row.person.id}`,
        kind: 'trainee-plan',
        title: row.person.name,
        detail: 'No workout plan assigned',
        actionLabel: 'Assign plan',
        canManage: true,
        person: row.person,
      });
    }
  }

  const hasClients = roster.length > 0;
  const liveCount = todaySessions.filter((item) => item.status === 'live').length;
  const checkedInCount = roster.filter((row) => row.checkedInToday).length;
  const assignedCount = roster.filter((row) => row.plan !== null).length;

  const metrics: TrackedMetric[] = [
    {
      id: 'today-sessions',
      label: 'Today’s sessions',
      value: String(todaySessions.length),
      detail: liveCount
        ? `${liveCount} live now`
        : `${upcoming.filter((item) => Date.parse(item.startsAt) <= now + 7 * 86400000).length} in next 7 days`,
      tone: liveCount ? 'lime' : 'default',
    },
    {
      id: 'check-ins',
      label: 'Checked in today',
      value: hasClients ? `${checkedInCount}/${roster.length}` : '—',
      detail: hasClients ? 'Studio day check-ins' : 'No trainees yet',
      unknown: !hasClients,
    },
    {
      id: 'prep-gaps',
      label: 'Prep gaps',
      value: hasClients || upcoming.length ? String(prepItems.length) : '—',
      detail:
        hasClients || upcoming.length
          ? `${assignedCount}/${roster.length} plans assigned`
          : 'No sessions or roster',
      unknown: !hasClients && !upcoming.length,
      tone: prepItems.length > 0 ? 'warning' : 'default',
    },
    {
      id: 'follow-ups',
      label: 'Follow-ups',
      value: hasClients ? String(followUps.length) : '—',
      detail: hasClients
        ? followUps.filter((row) => row.hasAlert).length
          ? `${followUps.filter((row) => row.hasAlert).length} self-reported ${followUps.filter((row) => row.hasAlert).length === 1 ? 'alert' : 'alerts'}`
          : 'Plans, check-ins & logs'
        : 'No trainees yet',
      unknown: !hasClients,
      tone: followUps.some((row) => row.hasAlert) ? 'danger' : 'default',
    },
  ];

  return {
    todayKey,
    studioDayKey,
    nextSession,
    nextSessionPrepGaps,
    todaySessions,
    upcomingLater,
    roster,
    prepItems,
    followUps,
    metrics,
    sessionPlanNames,
    hasClients,
  };
}

/**
 * Pure member Home view model composed from the member's authorized WorkspaceData.
 * Missing measurements (no logged sets, no check-in, skipped answers) stay null/unknown.
 */
export function buildMemberDailyView(
  data: WorkspaceData,
  timeZone = 'UTC',
  now = Date.now(),
): MemberDailyView {
  const todayKey = zoneDay(new Date(now), timeZone);
  const studioDayKey = studioToday(new Date(now));
  const upcomingSessions = data.classes
    .filter((item) => isUpcomingSession(item, now))
    .sort(compareSessions);
  const recentSessions = data.classes
    .filter(
      (item) => item.status === 'completed' && Date.parse(item.startsAt) >= now - 30 * 86400000,
    )
    .sort(compareSessions)
    .slice(0, 3);
  const assignment =
    data.assignments.find((item) => item.userId === data.user.id) ?? data.assignments[0];
  const assignedPlan = assignment
    ? (data.plans.find((plan) => plan.id === assignment.planId) ?? null)
    : null;
  const ownCheckIns = data.checkIns
    .filter((entry) => entry.userId === data.user.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const latestCheckIn = ownCheckIns[0] ?? null;
  const checkedInToday = checkInIsOnStudioDay(latestCheckIn, studioDayKey);

  const ownSets = data.workoutSets.filter(
    (set) =>
      set.userId === data.user.id &&
      Date.parse(set.endedAt) >= now - 7 * 86400000 &&
      Date.parse(set.endedAt) <= now,
  );
  const hasOwnSets = ownSets.length > 0;
  const ownSummary = summarizeWorkouts(ownSets, timeZone);

  const firstUpcoming = upcomingSessions[0] ?? null;
  let nextAction: MemberNextAction;
  if (firstUpcoming?.status === 'live') {
    nextAction = {
      kind: 'live-session',
      kicker: 'LIVE NOW',
      title: firstUpcoming.title,
      ctaLabel: 'Join session',
      session: firstUpcoming,
      plan: assignedPlan,
    };
  } else if (firstUpcoming && sessionFallsOnDay(firstUpcoming, todayKey, timeZone)) {
    nextAction = {
      kind: 'today-session',
      kicker: 'TODAY’S SESSION',
      title: firstUpcoming.title,
      ctaLabel: 'Open studio',
      session: firstUpcoming,
      plan: assignedPlan,
    };
  } else if (firstUpcoming) {
    nextAction = {
      kind: 'upcoming-session',
      kicker: 'NEXT IN YOUR STUDIO',
      title: firstUpcoming.title,
      ctaLabel: 'Open studio',
      session: firstUpcoming,
      plan: assignedPlan,
    };
  } else if (assignedPlan) {
    nextAction = {
      kind: 'assigned-plan',
      kicker: 'TODAY’S TRAINING',
      title: assignedPlan.name,
      ctaLabel: 'Train assigned plan',
      session: null,
      plan: assignedPlan,
    };
  } else if (!checkedInToday) {
    nextAction = {
      kind: 'check-in',
      kicker: 'DAILY CHECK-IN',
      title: 'Share how you feel before you move.',
      ctaLabel: 'Check in now',
      session: null,
      plan: null,
    };
  } else {
    nextAction = {
      kind: 'practice',
      kicker: 'READY TO MOVE',
      title: 'Good movement starts with connection.',
      ctaLabel: 'Explore practice',
      session: null,
      plan: null,
    };
  }

  const metrics: TrackedMetric[] = [
    {
      id: 'training-days',
      label: 'Training days (7d)',
      value: hasOwnSets ? String(ownSummary.trainingDays) : '—',
      detail: hasOwnSets ? 'Days with saved activity' : 'No logs yet',
      unknown: !hasOwnSets,
    },
    {
      id: 'completed-sets',
      label: 'Completed sets (7d)',
      value: hasOwnSets ? String(ownSummary.completedSets) : '—',
      detail: hasOwnSets ? `of ${ownSummary.sets} saved sets` : 'No logs yet',
      unknown: !hasOwnSets,
    },
    {
      id: 'active-time',
      label: 'Active time (7d)',
      value: hasOwnSets ? `${Math.round(ownSummary.activeMs / 60000)} min` : '—',
      detail: hasOwnSets ? 'Observed workout time' : 'No logs yet',
      unknown: !hasOwnSets,
    },
    {
      id: 'check-in-energy',
      label: checkedInToday ? 'Energy today' : 'Latest energy',
      value: latestCheckIn ? `${latestCheckIn.energy}/5` : '—',
      detail: latestCheckIn
        ? `Soreness ${latestCheckIn.soreness}/5${latestCheckIn.sleepHours !== null ? ` · Sleep ${latestCheckIn.sleepHours}h` : ''}`
        : 'Not checked in',
      unknown: !latestCheckIn,
    },
  ];

  return {
    todayKey,
    studioDayKey,
    nextAction,
    upcomingSessions,
    recentSessions,
    assignedPlan,
    latestCheckIn,
    checkedInToday,
    checkInJournalLine: journalSummary(latestCheckIn?.journal),
    hasOwnSets,
    ownSummary,
    metrics,
  };
}

/**
 * Summarizes only entries matching `date` without turning missing energy, protein or water into 0.
 */
export function summarizeTodayNutrition(
  entries: (NutritionEntry & { byCoach?: boolean })[],
  profile: Pick<NutritionProfile, 'calories' | 'protein' | 'waterMl' | 'shareWithCoach'>,
  date: string,
): TodayNutritionSummary {
  const todayEntries = entries.filter((entry) => entry.date === date);
  const totals = nutritionTotals(todayEntries);
  const hasWater = todayEntries.some((entry) => entry.meal === 'Water' || entry.waterMl > 0);
  return {
    date,
    entryCount: todayEntries.length,
    byCoachCount: todayEntries.filter((entry) => entry.byCoach).length,
    shareWithCoach: Boolean(profile.shareWithCoach),
    calories: {
      value: totals.calories.known > 0 ? totals.calories.value : null,
      target: profile.calories ?? null,
      known: totals.calories.known,
    },
    protein: {
      value: totals.protein.known > 0 ? totals.protein.value : null,
      target: profile.protein ?? null,
      known: totals.protein.known,
    },
    waterMl: {
      value: hasWater ? totals.waterMl : null,
      target: profile.waterMl ?? null,
    },
  };
}
