'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Download,
  Flame,
  Sparkles,
  Timer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { WorkspaceData, WorkoutSetView, ClientView } from '@/lib/types';
import { exercises, exerciseName } from '@/lib/catalog';
import {
  summarizeWorkouts,
  workoutCsv,
  effectiveWorkoutSet,
  groupExerciseBreakdown,
  showsRepTempo,
} from '@/lib/progress-metrics';
import {
  SOURCE_META,
  activitySourceSeries,
  checkInTrends,
  classifySource,
  coachCohortRows,
  exerciseTrend,
  sourceBadgeText,
  sourceBreakdown,
  targetRate,
  windowTrendSplit,
  type CohortStatus,
  type MeasurementBucket,
} from '@/lib/progress-visuals';
import { fetchJson } from '@/lib/client';
import { limbModeLabel } from '@/lib/exercise-library';
import { traineeInsight } from '@/lib/coaching-insights';
import { journalSummary } from '@/lib/daily-check-in';
import { isHoldExercise } from '@/lib/exercise-profiles';
import { pendingWorkoutSets, retryWorkoutSets } from '@/lib/workout-save';
import { useTimeFormat } from './time-provider';
import { EmptyState, SectionTitle } from './ui';
import {
  DotScale,
  MiniProgressBar,
  ProgressRing,
  ReadinessStrip,
  SourceMixStrip,
  SparkLine,
  StackedActivityChart,
} from './progress-charts';
import s from './training-progress.module.css';

const number = (value: number | null, suffix = '') =>
  value === null ? '—' : `${Math.round(value * 10) / 10}${suffix}`;

const COHORT_STATUS_LABEL: Record<CohortStatus, string> = {
  attention: 'Check-in alert',
  watch: 'Needs follow-up',
  new: 'New member',
  steady: 'On track',
};

function Metric({
  label,
  value,
  detail,
  delta,
  extra,
}: {
  label: string;
  value: string | number;
  detail: string;
  delta?: { text: string; tone: 'up' | 'down' | 'neutral' } | null;
  extra?: React.ReactNode;
}) {
  return (
    <section className="progress-metric">
      <div className={s.metricTop}>
        <span>{label}</span>
      </div>
      <div className={s.metricValueRow}>
        <strong>{value}</strong>
        {extra}
      </div>
      {delta && (
        <span
          className={s.metricDelta}
          data-tone={delta.tone === 'neutral' ? undefined : delta.tone}
        >
          {delta.tone === 'up' && <TrendingUp size={12} aria-hidden="true" />}
          {delta.tone === 'down' && <TrendingDown size={12} aria-hidden="true" />}
          {delta.text}
        </span>
      )}
      <small>{detail}</small>
    </section>
  );
}

export function TrainingProgress({
  data,
  onPractice,
  initialClient = 'all',
  onRefresh,
}: {
  data: WorkspaceData;
  onPractice: () => void;
  initialClient?: string;
  onRefresh?: () => Promise<void>;
}) {
  const [days, setDays] = useState(30),
    [client, setClient] = useState(initialClient),
    [exercise, setExercise] = useState('all'),
    [source, setSource] = useState('all');
  const [recordSourceFilter, setRecordSourceFilter] = useState<'all' | MeasurementBucket>('all');
  const [cohortFilter, setCohortFilter] = useState<'all' | 'attention' | 'quiet' | 'no-plan'>(
    'all',
  );
  const [cohortQuery, setCohortQuery] = useState('');
  const [visibleRecords, setVisibleRecords] = useState(50);
  const [tab, setTab] = useState<'overview' | 'detail' | 'records'>('overview');
  const [pending, setPending] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [referenceNow, setReferenceNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setPending(pendingWorkoutSets(data.user.id));
    update();
    window.addEventListener('focus', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('focus', update);
      window.removeEventListener('storage', update);
    };
  }, [data.user.id]);
  const { dateLabel, timeLabel, timeZone } = useTimeFormat();
  type HistoryPage = {
    records: WorkoutSetView[];
    totals?: ReturnType<typeof summarizeWorkouts>;
    nextCursor: string | null;
    totalsTruncated?: boolean;
    byUser?: Record<string, ReturnType<typeof summarizeWorkouts>>;
    breakdown?: {
      exercise: string;
      name: string;
      version: string;
      summary: ReturnType<typeof summarizeWorkouts>;
      recentQuality: number[];
    }[];
  };
  const [history, setHistory] = useState<HistoryPage | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const historyQuery = new URLSearchParams({
    days: String(days),
    exercise,
    source,
    timeZone,
    ...(client !== 'all'
      ? { userId: client }
      : data.user.role === 'coach'
        ? { cohort: 'true' }
        : {}),
  }).toString();
  const workoutSnapshot = `${data.workoutSets.length}:${data.workoutSets[0]?.id ?? ''}`;
  const historyKey = `${data.user.id}:${historyQuery}:${historyRevision}:${workoutSnapshot}`;
  const latestHistoryKey = useRef(historyKey);
  useEffect(() => {
    latestHistoryKey.current = historyKey;
  }, [historyKey]);
  useEffect(() => {
    if (data.demo) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setHistoryBusy(true);
      setHistoryError('');
      setHistory(null);
    }, 0);
    void fetchJson<HistoryPage>(`/api/workout-history?${historyQuery}`, {
      signal: controller.signal,
    })
      .then((page) => {
        if (!controller.signal.aborted) {
          setHistory(page);
          setReferenceNow(Date.now());
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setHistoryError(error instanceof Error ? error.message : 'History could not load.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryBusy(false);
      });
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [data.demo, data.user.id, historyQuery, historyRevision, workoutSnapshot]);
  const coach = data.user.role === 'coach';
  const cohort = coach && client === 'all';
  const cutoff = referenceNow - days * 86400000;
  const sets = useMemo(
    () =>
      (history?.records ?? data.workoutSets)
        .map(effectiveWorkoutSet)
        .filter(
          (set) =>
            Date.parse(set.endedAt) >= cutoff &&
            (cohort
              ? data.clients.some((person) => person.id === set.userId)
              : client === 'all'
                ? set.userId === data.user.id
                : set.userId === client) &&
            (exercise === 'all' || set.exercise === exercise) &&
            (source === 'all' || (source === 'live' ? !!set.classId : !set.classId)),
        )
        .sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt)),
    [
      history?.records,
      data.workoutSets,
      data.clients,
      data.user.id,
      cutoff,
      cohort,
      client,
      exercise,
      source,
    ],
  );
  const totals = history?.totals ?? summarizeWorkouts(sets, timeZone);
  const isPartialWindow = !!history?.nextCursor;
  const completionPct = targetRate(totals.completedSets, totals.sets);
  const series = useMemo(
    () => activitySourceSeries(sets, days, timeZone, referenceNow),
    [sets, days, timeZone, referenceNow],
  );
  const sourceStats = useMemo(() => sourceBreakdown(sets), [sets]);
  const trendSplit = useMemo(
    () => windowTrendSplit(sets, days, referenceNow, isPartialWindow || !!history?.totalsTruncated),
    [sets, days, referenceNow, isPartialWindow, history?.totalsTruncated],
  );
  const displayExercises = [
    ...exercises,
    ...(data.customExercises ?? []),
    ...(history?.breakdown ?? [])
      .filter(
        (b, i, all) =>
          all.findIndex((g) => g.exercise === b.exercise) === i &&
          !exercises.some((e) => e.id === b.exercise) &&
          !data.customExercises?.some((e) => e.id === b.exercise),
      )
      .map((b) => ({ id: b.exercise, name: b.name })),
  ];
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'detail', label: cohort ? 'Trainees' : 'Exercises' },
    { id: 'records', label: 'Records' },
  ] as const;
  const exerciseGroups = groupExerciseBreakdown(
    history?.breakdown ??
      [...new Set(sets.map((set) => `${set.exercise}\n${set.ruleVersion}`))].map((key) => {
        const [ex, version] = key.split('\n');
        const records = sets.filter((set) => set.exercise === ex && set.ruleVersion === version);
        return {
          exercise: ex,
          name: records[0].exerciseLabel ?? exerciseName(records[0].exercise),
          version,
          summary: summarizeWorkouts(records, timeZone),
          recentQuality: records
            .filter((set) => classifySource(set) !== 'manual' && set.qualityScore !== null)
            .slice(0, 5)
            .reverse()
            .map((set) => Math.round(set.qualityScore!)),
        };
      }),
  );
  const filteredCheckIns = useMemo(
    () =>
      data.checkIns.filter(
        (entry) =>
          Date.parse(entry.createdAt) >= cutoff &&
          (cohort
            ? data.clients.some((person) => person.id === entry.userId)
            : client === 'all'
              ? entry.userId === data.user.id
              : entry.userId === client),
      ),
    [data.checkIns, data.clients, data.user.id, cutoff, cohort, client],
  );
  const checkIns = filteredCheckIns.slice(0, 10);
  const recoveryTrends = useMemo(
    () => checkInTrends(filteredCheckIns, timeZone),
    [filteredCheckIns, timeZone],
  );
  const cohortRows = useMemo(
    () =>
      cohort
        ? coachCohortRows({
            data,
            sets,
            byUser: history?.byUser,
            timeZone,
            now: referenceNow,
          })
        : [],
    [cohort, data, sets, history?.byUser, timeZone, referenceNow],
  );
  const attentionRows = cohortRows.filter((r) => r.status === 'attention');
  const quietRows = cohortRows.filter((r) => r.isQuiet);
  const noPlanRows = cohortRows.filter((r) => !r.hasPlan);
  const visibleCohortRows = cohortRows.filter((row) => {
    if (cohortFilter === 'attention' && row.status !== 'attention') return false;
    if (cohortFilter === 'quiet' && !row.isQuiet) return false;
    if (cohortFilter === 'no-plan' && row.hasPlan) return false;
    const q = cohortQuery.trim().toLowerCase();
    return (
      !q || row.person.name.toLowerCase().includes(q) || row.person.goal.toLowerCase().includes(q)
    );
  });
  const topActiveCohort = [...cohortRows]
    .filter((r) => r.activeMinutes > 0)
    .sort((a, b) => b.activeMinutes - a.activeMinutes)
    .slice(0, 5);
  const topActiveMax = Math.max(1, ...topActiveCohort.map((r) => r.activeMinutes));

  const filteredRecordSets =
    recordSourceFilter === 'all'
      ? sets
      : sets.filter((set) => classifySource(set) === recordSourceFilter);
  const recordSourceCounts = {
    all: sets.length,
    camera: sourceStats.items.find((i) => i.source === 'camera')?.sets ?? 0,
    manual: sourceStats.items.find((i) => i.source === 'manual')?.sets ?? 0,
    legacy: sourceStats.items.find((i) => i.source === 'legacy')?.sets ?? 0,
  };
  const legacy = data.classes
    .filter(
      (item) =>
        item.status === 'completed' &&
        Date.parse(item.startsAt) >= cutoff &&
        source !== 'practice' &&
        exercise === 'all',
    )
    .map((item) => ({
      ...item,
      participants: item.participants.filter(
        (person) =>
          (client === 'all' || person.id === client) &&
          !data.workoutSets.some((set) => set.classId === item.id && set.userId === person.id),
      ),
    }))
    .filter((item) => item.participants.length > 0);
  const activeClientName =
    client === 'all'
      ? null
      : client === data.user.id
        ? 'My practice'
        : (data.clients.find((c) => c.id === client)?.name ?? null);
  const hasCameraCoverage =
    coach &&
    (totals.trackedMs > 0 || sourceStats.items.some((i) => i.source === 'camera' && i.sets > 0));
  const resetFilters = () => {
    setVisibleRecords(50);
    setRecordSourceFilter('all');
    setReferenceNow(Date.now());
  };

  return (
    <div className="training-progress">
      <div className="page-heading">
        <div>
          <span className="eyebrow">TRAINING & CONSISTENCY</span>
          <h1>Insights</h1>
          <p>
            {activeClientName
              ? `Showing ${activeClientName} across the last ${days} days.`
              : 'Completed sets, observed movement, and coach-supported progress.'}
          </p>
        </div>
        <button
          className="button outline"
          disabled={!sets.length}
          onClick={async () => {
            let records = sets;
            if (!data.demo) {
              setHistoryBusy(true);
              try {
                records = [];
                let cursor: string | null = null;
                do {
                  const page: HistoryPage = await fetchJson(
                    `/api/workout-history?${historyQuery}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
                  );
                  records.push(...page.records);
                  cursor = page.nextCursor;
                } while (cursor);
              } catch {
                setHistoryError('Export could not load all records. Retry when connected.');
                return;
              } finally {
                setHistoryBusy(false);
              }
            }
            const url = URL.createObjectURL(
              new Blob([workoutCsv(records)], { type: 'text/csv;charset=utf-8' }),
            );
            const link = document.createElement('a');
            link.href = url;
            link.download = 'geez-squad-workouts.csv';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          <Download size={16} />
          Export CSV
        </button>
      </div>
      {historyBusy && <p role="status">Loading complete workout history…</p>}
      {historyError && (
        <p className="inline-error" role="alert">
          {historyError}{' '}
          <button className="text-link" onClick={() => setHistoryRevision((n) => n + 1)}>
            Retry history
          </button>
        </p>
      )}
      {!data.demo && (pending > 0 || saveMessage) && (
        <div className="inline-notice record-recovery">
          <p role="status">
            {saveMessage ||
              `${pending} exercise record${pending === 1 ? '' : 's'} on this device still need to be saved.`}
          </p>
          {pending > 0 && (
            <button
              className="button outline"
              disabled={retrying}
              onClick={async () => {
                setRetrying(true);
                setSaveMessage('');
                try {
                  await retryWorkoutSets(data.user.id);
                  setSaveMessage('Exercise records saved.');
                } catch (error) {
                  setSaveMessage(
                    error instanceof Error ? error.message : 'Could not save. Please retry.',
                  );
                } finally {
                  setPending(pendingWorkoutSets(data.user.id));
                  try {
                    await onRefresh?.();
                  } catch {
                    setSaveMessage(
                      'History could not refresh. Reload to check your saved records.',
                    );
                  }
                  setRetrying(false);
                }
              }}
            >
              {retrying ? 'Saving records…' : 'Retry pending saves'}
            </button>
          )}
        </div>
      )}
      <div className="progress-filters">
        <label>
          Period
          <select
            aria-label="Insights date range"
            value={days}
            onChange={(event) => {
              setDays(Number(event.target.value));
              resetFilters();
            }}
          >
            {[7, 30, 90].map((value) => (
              <option key={value} value={value}>
                Last {value} days
              </option>
            ))}
          </select>
        </label>
        {coach && (
          <label>
            Client
            <select
              value={client}
              onChange={(event) => {
                setClient(event.target.value);
                resetFilters();
              }}
            >
              <option value="all">
                {data.permissions?.admin || data.demo ? 'All studio trainees' : 'All your trainees'}
              </option>
              <option value={data.user.id}>My practice</option>
              {data.clients.map((person) => (
                <option value={person.id} key={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Exercise
          <select
            value={exercise}
            onChange={(event) => {
              setExercise(event.target.value);
              resetFilters();
            }}
          >
            <option value="all">All exercises</option>
            {displayExercises.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Training
          <select
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              resetFilters();
            }}
          >
            <option value="all">Live & practice</option>
            <option value="live">Live coaching</option>
            <option value="practice">Saved practice</option>
          </select>
        </label>
      </div>
      {history?.totalsTruncated && (
        <p className="inline-notice" role="status">
          Totals cover the most recent 20,000 saved sets in this view. Narrow the filters for exact
          totals.
        </p>
      )}
      <div className="insight-tabs" role="tablist" aria-label="Insights sections">
        {tabs.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`insights-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls="insights-panel"
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            onKeyDown={(event) => {
              const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
              if (!step) return;
              event.preventDefault();
              const next = tabs[(index + step + tabs.length) % tabs.length].id;
              setTab(next);
              document.getElementById(`insights-tab-${next}`)?.focus();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        className="insight-panel"
        role="tabpanel"
        id="insights-panel"
        aria-labelledby={`insights-tab-${tab}`}
      >
        {tab === 'overview' && (
          <>
            {/* Actionable summary banner tailored to coach cohort vs individual trainee */}
            {cohort &&
            (attentionRows.length > 0 || noPlanRows.length > 0 || quietRows.length > 0) ? (
              <section
                className={s.callout}
                data-tone={attentionRows.length > 0 ? 'attention' : 'accent'}
                aria-label="Coaching priority summary"
              >
                <div className={s.calloutBody}>
                  <span className={s.calloutIcon} aria-hidden="true">
                    {attentionRows.length > 0 ? (
                      <AlertTriangle size={18} />
                    ) : (
                      <Sparkles size={18} />
                    )}
                  </span>
                  <div className={s.calloutText}>
                    <strong>
                      {attentionRows.length > 0
                        ? `${attentionRows.length} ${attentionRows.length === 1 ? 'trainee needs' : 'trainees need'} a check-in follow-up`
                        : `${quietRows.length + noPlanRows.length} coaching actions open`}
                    </strong>
                    <span>
                      {[
                        attentionRows.length > 0 && 'Low energy or high soreness reported in 24h',
                        quietRows.length > 0 && `${quietRows.length} quiet for 7 days`,
                        noPlanRows.length > 0 && `${noPlanRows.length} without an assigned plan`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                </div>
                <div className={s.calloutActions}>
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => {
                      setCohortFilter(
                        attentionRows.length > 0
                          ? 'attention'
                          : quietRows.length > 0
                            ? 'quiet'
                            : 'no-plan',
                      );
                      setTab('detail');
                    }}
                  >
                    Review trainees
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </section>
            ) : !cohort && totals.sets > 0 ? (
              <section className={s.callout} data-tone="accent" aria-label="Training highlight">
                <div className={s.calloutBody}>
                  <span className={s.calloutIcon} aria-hidden="true">
                    <Flame size={18} />
                  </span>
                  <div className={s.calloutText}>
                    <strong>
                      {series.peakBucket
                        ? `Most active ${series.weekly ? 'week' : 'day'}: ${series.peakBucket.label} (${series.peakBucket.totalMinutes} min)`
                        : `${totals.completedSets} of ${totals.sets} sets reached target`}
                    </strong>
                    <span>
                      {totals.trainingDays} active {totals.trainingDays === 1 ? 'day' : 'days'} in
                      this {days}-day view
                      {series.longestActiveRun >= 2 && !series.weekly
                        ? ` · longest loaded run: ${series.longestActiveRun} days`
                        : ''}
                      {sourceStats.hasMixedSources
                        ? ' · mixes multiple measurement sources below'
                        : ''}
                    </span>
                  </div>
                </div>
                <div className={s.calloutActions}>
                  <button type="button" className="button outline" onClick={() => setTab('detail')}>
                    See exercises
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </section>
            ) : null}

            <div className="progress-metrics-grid">
              <Metric
                label={cohort ? 'Trainees with saved activity' : 'Training days'}
                value={
                  cohort
                    ? history?.byUser
                      ? Object.values(history.byUser).filter((u) => u.reps > 0 || u.holdMs > 0)
                          .length
                      : new Set(
                          sets
                            .filter((set) => set.reps > 0 || set.holdMs > 0)
                            .map((set) => set.userId),
                        ).size
                    : totals.trainingDays
                }
                detail={`Within the selected ${days} days`}
              />
              <Metric
                label="Completed sets"
                value={totals.completedSets}
                detail={`${totals.sets} saved workout sets`}
                delta={
                  trendSplit && trendSplit.setDelta !== 0
                    ? {
                        text: `${trendSplit.setDelta > 0 ? '+' : ''}${trendSplit.setDelta} vs prior half`,
                        tone: trendSplit.setDelta > 0 ? 'up' : 'down',
                      }
                    : null
                }
              />
              <Metric
                label="Active training"
                value={`${number(totals.activeMs / 60000)} min`}
                detail="Observed intervals; pauses excluded"
                delta={
                  trendSplit && trendSplit.minuteDeltaPercent !== null
                    ? {
                        text: `${trendSplit.minuteDeltaPercent > 0 ? '+' : ''}${trendSplit.minuteDeltaPercent}% vs prior half`,
                        tone:
                          trendSplit.minuteDeltaPercent > 0
                            ? 'up'
                            : trendSplit.minuteDeltaPercent < 0
                              ? 'down'
                              : 'neutral',
                      }
                    : null
                }
              />
              <Metric
                label="Targets reached"
                value={completionPct === null ? '—' : `${completionPct}%`}
                detail="Sets that reached their rep or hold target"
                extra={
                  <ProgressRing
                    value={completionPct}
                    label="Targets reached"
                    tone={
                      completionPct !== null && completionPct >= 80
                        ? 'success'
                        : completionPct !== null && completionPct >= 55
                          ? 'brand'
                          : 'warn'
                    }
                  />
                }
              />
            </div>

            <section className="panel progress-activity" aria-labelledby="progress-activity-title">
              <div className="progress-activity-head">
                <h2 id="progress-activity-title">Active training over time</h2>
                <span className="microcopy">
                  {series.weekly ? 'Weekly totals' : 'Daily totals'} · {timeZone}
                </span>
              </div>
              {sets.length ? (
                <>
                  <StackedActivityChart
                    buckets={series.buckets}
                    peakKey={series.peakBucket?.key}
                    caption={
                      isPartialWindow
                        ? `Minutes of observed training from the ${sets.length} most recent loaded sets, split by recorded source. Load more records in the Records tab to extend the chart.`
                        : 'Minutes of observed training per period, split by recorded source. Empty days stay zero; pauses are excluded.'
                    }
                  />
                  <div className={s.activityStats}>
                    <span>
                      <strong>{series.activeBuckets}</strong>/{series.buckets.length} active{' '}
                      {series.weekly ? 'weeks' : 'days'}
                    </span>
                    {series.avgMinutesPerActiveBucket !== null && (
                      <span>
                        <strong>{series.avgMinutesPerActiveBucket} min</strong> avg per active{' '}
                        {series.weekly ? 'week' : 'day'}
                      </span>
                    )}
                    {!series.weekly && series.longestActiveRun >= 2 && (
                      <span>
                        <strong>{series.longestActiveRun} days</strong> longest run
                      </span>
                    )}
                    {isPartialWindow && (
                      <span>Totals above cover the full window; chart reflects loaded sets.</span>
                    )}
                  </div>
                  <SourceMixStrip
                    breakdown={sourceStats}
                    note={
                      isPartialWindow
                        ? `Source split reflects the ${sets.length} most recently loaded sets.`
                        : sourceStats.hasMixedSources
                          ? 'Camera estimates (beta), self-reported/timed logs, and older untagged records stay separated.'
                          : undefined
                    }
                  />
                </>
              ) : (
                <p className="microcopy">
                  Saved sets will chart here once training is recorded in this period.
                </p>
              )}
            </section>

            {/* Coach-only quick views: priority trainees & camera tracking coverage */}
            {coach && (cohort || hasCameraCoverage) && (
              <div className={s.overviewGrid}>
                {cohort && (
                  <section className={`panel ${s.overviewCard}`} aria-label="Priority follow-ups">
                    <SectionTitle
                      title="Who needs attention"
                      detail="Ranked by fresh check-in alerts, quiet weeks, and plan gaps"
                      action={
                        cohortRows.length > 0 ? (
                          <button
                            type="button"
                            className="text-link"
                            onClick={() => {
                              setCohortFilter('all');
                              setTab('detail');
                            }}
                          >
                            All {cohortRows.length}
                          </button>
                        ) : undefined
                      }
                    />
                    {cohortRows.filter((r) => r.reasons.length > 0).length ? (
                      <div className={s.quickList}>
                        {cohortRows
                          .filter((r) => r.reasons.length > 0)
                          .slice(0, 4)
                          .map((row) => (
                            <button
                              key={row.person.id}
                              type="button"
                              className={s.quickItem}
                              onClick={() => {
                                setClient(row.person.id);
                                resetFilters();
                              }}
                            >
                              <span>
                                <strong>{row.person.name}</strong>
                                <small>{row.reasons.join(' · ')}</small>
                              </span>
                              <span className={s.statusBadge} data-status={row.status}>
                                {COHORT_STATUS_LABEL[row.status]}
                              </span>
                            </button>
                          ))}
                      </div>
                    ) : (
                      <p className="microcopy">
                        No open check-in alerts, missing plans, or quiet weeks right now.
                      </p>
                    )}
                  </section>
                )}
                {hasCameraCoverage && (
                  <section
                    className={`panel ${s.overviewCard}`}
                    aria-label="Camera tracking overview"
                  >
                    <SectionTitle
                      title="Coach counting assistant"
                      detail="Camera estimates (beta) across matching saved sets"
                    />
                    <div className={s.coachMetricGrid}>
                      <div className={s.coachMetricBox}>
                        <span>Tracking coverage</span>
                        <strong>{number(totals.coverage, '%')}</strong>
                        <small>Tracked / observed active time</small>
                      </div>
                      <div className={s.coachMetricBox}>
                        <span>Rejected cycles</span>
                        <strong>{totals.rejectedReps}</strong>
                        <small>Short or different movement cycles</small>
                      </div>
                      <div className={s.coachMetricBox}>
                        <span>Form estimate</span>
                        <strong>{number(totals.form, '%')}</strong>
                        <small>Time-weighted camera estimate</small>
                      </div>
                      <div className={s.coachMetricBox}>
                        <span>Loaded volume</span>
                        <strong>{totals.loadedSets ? `${number(totals.loadVolume)}` : '—'}</strong>
                        <small>
                          {totals.loadedSets ? 'kg·reps (explicit basis)' : 'No load basis logged'}
                        </small>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            )}

            {!cohort && (
              <details className="panel measurement-details">
                <summary>Measurement details</summary>
                <p className="microcopy">
                  Compare movement quality within the same exercise and rule version below.
                </p>
                <div className="progress-metrics-grid">
                  <Metric
                    label="Tracked reps"
                    value={totals.reps}
                    detail="Completed movement cycles"
                  />
                  <Metric
                    label="Aligned holds"
                    value={`${Math.round(totals.holdMs / 1000)}s`}
                    detail="Observed plank / side-plank time"
                  />
                  <Metric
                    label="Tracking coverage"
                    value={number(totals.coverage, '%')}
                    detail="Reliable tracked / observed active time"
                  />
                  <Metric
                    label="Reported load volume"
                    value={totals.loadedSets ? `${number(totals.loadVolume)} kg·reps` : '—'}
                    detail="Entered external load × counted reps"
                  />
                </div>
              </details>
            )}

            {!!checkIns.length && (
              <section className="panel" aria-label="Check-in and recovery">
                <SectionTitle
                  title="Check-in history"
                  detail={`Trends from ${filteredCheckIns.length} ${filteredCheckIns.length === 1 ? 'report' : 'reports'} in the selected period${recoveryTrends.attentionCount ? ` · ${recoveryTrends.attentionCount} flagged` : ''}`}
                />
                <ReadinessStrip trends={recoveryTrends} />
                <details className={s.checkInDisclosure} open={checkIns.length <= 3}>
                  <summary>
                    Latest {checkIns.length} check-in {checkIns.length === 1 ? 'note' : 'notes'}
                  </summary>
                  <div className={s.checkInList}>
                    {checkIns.map((entry) => (
                      <article className="client-check-in" key={entry.id}>
                        <div className={s.checkInRowHead}>
                          <strong>
                            {coach ? `${entry.userName} · ` : ''}
                            {dateLabel(entry.createdAt)}
                          </strong>
                          <div className={s.checkInDots}>
                            <span className={s.checkInMetricPair}>
                              Energy {entry.energy}/5
                              <DotScale
                                value={entry.energy}
                                label="Energy"
                                tone={
                                  entry.energy >= 4 ? 'good' : entry.energy <= 2 ? 'alert' : 'warn'
                                }
                              />
                            </span>
                            <span className={s.checkInMetricPair}>
                              Soreness {entry.soreness}/5
                              <DotScale
                                value={entry.soreness}
                                label="Soreness"
                                tone={
                                  entry.soreness >= 4
                                    ? 'alert'
                                    : entry.soreness === 3
                                      ? 'warn'
                                      : 'good'
                                }
                              />
                            </span>
                          </div>
                        </div>
                        <span>
                          {entry.effort === null ? '' : `Effort ${entry.effort}/10`}
                          {entry.sleepHours === null
                            ? ''
                            : `${entry.effort !== null ? ' · ' : ''}Sleep ${entry.sleepHours}h`}
                          {entry.bodyweightKg === null
                            ? ''
                            : `${entry.effort !== null || entry.sleepHours !== null ? ' · ' : ''}Bodyweight ${entry.bodyweightKg}kg`}
                        </span>
                        {journalSummary(entry.journal) && (
                          <span>{journalSummary(entry.journal)}</span>
                        )}
                        {entry.note && <p>{entry.note}</p>}
                      </article>
                    ))}
                  </div>
                </details>
              </section>
            )}
          </>
        )}

        {tab === 'detail' && (
          <>
            {cohort && (
              <>
                {topActiveCohort.length > 0 && (
                  <section className="panel" aria-label="Active training comparison">
                    <SectionTitle
                      title="Active time by trainee"
                      detail={`Top ${topActiveCohort.length} in the last ${days} days · select to inspect`}
                    />
                    <div className={s.miniBarList}>
                      {topActiveCohort.map((row) => (
                        <button
                          key={row.person.id}
                          type="button"
                          className={s.miniBarRow}
                          onClick={() => {
                            setClient(row.person.id);
                            resetFilters();
                          }}
                        >
                          <span>{row.person.name}</span>
                          <span className={s.miniBarTrack} aria-hidden="true">
                            <span
                              className={s.miniBarFill}
                              style={{
                                width: `${Math.max(4, (row.activeMinutes / topActiveMax) * 100)}%`,
                              }}
                            />
                          </span>
                          <b>{row.activeMinutes} min</b>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
                <section className="panel">
                  <SectionTitle
                    title="Trainee training progress"
                    detail="Select a trainee to review their exercises and saved sets"
                  />
                  {!!data.clients.length && (
                    <div className={s.chipBar}>
                      <div className={s.chipGroup} role="group" aria-label="Filter trainees">
                        {(
                          [
                            ['all', 'All', cohortRows.length],
                            ['attention', 'Alerts', attentionRows.length],
                            ['quiet', 'Quiet 7d', quietRows.length],
                            ['no-plan', 'No plan', noPlanRows.length],
                          ] as const
                        ).map(([id, label, count]) => (
                          <button
                            key={id}
                            type="button"
                            className={s.chip}
                            aria-pressed={cohortFilter === id}
                            onClick={() => setCohortFilter(id)}
                          >
                            {label} <span className={s.chipCount}>{count}</span>
                          </button>
                        ))}
                      </div>
                      <input
                        type="search"
                        className={s.cohortSearch}
                        aria-label="Search trainees"
                        placeholder="Search name or goal…"
                        value={cohortQuery}
                        onChange={(e) => setCohortQuery(e.target.value)}
                      />
                    </div>
                  )}
                  <div className="trainee-progress-list">
                    {visibleCohortRows.map((row) => {
                      const hasLoadedSources =
                        row.sourceCounts.camera +
                          row.sourceCounts.manual +
                          row.sourceCounts.legacy >
                        0;
                      return (
                        <button
                          className={s.cohortRow}
                          key={row.person.id}
                          onClick={() => {
                            setClient(row.person.id);
                            resetFilters();
                          }}
                        >
                          <div className={s.cohortPerson}>
                            <div className={s.cohortNameLine}>
                              <strong>{row.person.name}</strong>
                              <span className={s.statusBadge} data-status={row.status}>
                                {COHORT_STATUS_LABEL[row.status]}
                              </span>
                            </div>
                            <span className={s.cohortSub}>
                              {row.reasons.length
                                ? row.reasons.join(' · ')
                                : row.recentCheckIn
                                  ? `Checked in · Energy ${row.recentCheckIn.energy}/5 · Soreness ${row.recentCheckIn.soreness}/5`
                                  : row.lastTrainingAt
                                    ? `Last saved set ${dateLabel(row.lastTrainingAt)}`
                                    : row.person.goal}
                            </span>
                            {hasLoadedSources && (
                              <span className={s.tagRow}>
                                {(['camera', 'manual', 'legacy'] as MeasurementBucket[])
                                  .filter((k) => row.sourceCounts[k] > 0)
                                  .map((k) => (
                                    <span key={k} className={s.sourceTag} data-source={k}>
                                      {SOURCE_META[k].shortLabel} {row.sourceCounts[k]}
                                    </span>
                                  ))}
                              </span>
                            )}
                          </div>
                          <div className={s.cohortProgress}>
                            <span>
                              <strong>{row.completedSets}</strong>/{row.totalSets} sets on target
                            </span>
                            <MiniProgressBar
                              value={row.completionRate}
                              label={`${row.person.name} target completion`}
                            />
                          </div>
                          <div className={s.cohortActivity}>
                            <strong>{row.activeMinutes} min</strong>
                            <span>
                              {row.trainingDays} {row.trainingDays === 1 ? 'day' : 'days'}
                            </span>
                          </div>
                          <span className="text-link">View progress</span>
                        </button>
                      );
                    })}
                    {!data.clients.length && (
                      <p>Invite trainees to begin tracking their progress.</p>
                    )}
                    {!!data.clients.length && !visibleCohortRows.length && (
                      <p className="microcopy">No trainees match the current filter or search.</p>
                    )}
                  </div>
                </section>
              </>
            )}
            {!cohort &&
              (sets.length ? (
                <section className="panel">
                  <SectionTitle
                    title="Exercise breakdown"
                    detail="Totals include every saved set. Measurements stay strictly within the same rule version."
                  />
                  <div className="exercise-progress-grid">
                    {exerciseGroups.map((group) => {
                      const summary = group.current.summary;
                      const pct = targetRate(group.completedSets, group.sets);
                      const trend = exerciseTrend(sets, group.exercise, group.current.version);
                      const displayName =
                        displayExercises.find((item) => item.id === group.exercise)?.name ??
                        group.current.name;
                      const showQualityTrend =
                        coach &&
                        (trend.qualityValues.some((v) => v !== null) ||
                          group.current.recentQuality.length > 0);
                      const qualitySeries = trend.qualityValues.some((v) => v !== null)
                        ? trend.qualityValues
                        : group.current.recentQuality;
                      return (
                        <article key={group.exercise} className="exercise-progress-card">
                          <div className={s.exerciseHead}>
                            <h3>{displayName}</h3>
                            <div className={s.tagRow}>
                              {trend.sources.map((src) => (
                                <span key={src} className={s.sourceTag} data-source={src}>
                                  {SOURCE_META[src].shortLabel}
                                </span>
                              ))}
                              {trend.correctedCount > 0 && (
                                <span className={s.correctedTag}>
                                  {trend.correctedCount} corrected
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="exercise-progress-values">
                            <span>
                              <strong>{group.reps || `${Math.round(group.holdMs / 1000)}s`}</strong>
                              {group.reps ? ' reps' : ' held'}
                            </span>
                            <span>
                              {group.completedSets}/{group.sets} targets reached
                            </span>
                          </div>
                          <div className={s.exerciseMeter}>
                            <MiniProgressBar
                              value={pct}
                              label={`${displayName} target completion`}
                            />
                            <span>
                              {pct === null ? '—' : `${pct}%`} hit target
                              {trend.bestAmount !== null
                                ? ` · best set: ${trend.bestAmount}${trend.hold ? 's' : ' reps'}`
                                : ''}
                            </span>
                          </div>
                          {coach ? (
                            <dl>
                              <div>
                                <dt>Quality</dt>
                                <dd>{number(summary.quality, ' /100')}</dd>
                              </div>
                              <div>
                                <dt>Range</dt>
                                <dd>{number(summary.range, '°')}</dd>
                              </div>
                              <div>
                                <dt>Rep tempo</dt>
                                <dd>{number(summary.tempo, 's')}</dd>
                              </div>
                              <div>
                                <dt>Form</dt>
                                <dd>{number(summary.form, ' /100')}</dd>
                              </div>
                            </dl>
                          ) : (
                            <dl>
                              <div>
                                <dt>Active time</dt>
                                <dd>{number(summary.activeMs / 60000, ' min')}</dd>
                              </div>
                              <div>
                                <dt>Training days</dt>
                                <dd>{summary.trainingDays}</dd>
                              </div>
                              <div>
                                <dt>Best set</dt>
                                <dd>
                                  {trend.bestAmount === null
                                    ? '—'
                                    : `${trend.bestAmount}${trend.hold ? 's' : ' reps'}`}
                                </dd>
                              </div>
                              <div>
                                <dt>Load volume</dt>
                                <dd>
                                  {summary.loadedSets
                                    ? `${number(summary.loadVolume)} kg·reps`
                                    : '—'}
                                </dd>
                              </div>
                            </dl>
                          )}

                          {trend.points.length >= 2 && (
                            <div className={s.sparkStack}>
                              <SparkLine
                                label={
                                  trend.hold
                                    ? 'Hold duration (loaded sets)'
                                    : 'Reps per set (loaded sets)'
                                }
                                values={trend.outputValues}
                                unit={trend.hold ? 's' : ''}
                                color="var(--data-blue)"
                                minBound={0}
                              />
                              {trend.hasLoadVolume && (
                                <SparkLine
                                  label="Load volume (explicit basis)"
                                  values={trend.volumeValues}
                                  unit=" kg·r"
                                  color="var(--brand)"
                                  minBound={0}
                                />
                              )}
                              {showQualityTrend && (
                                <SparkLine
                                  label={`Camera quality (${group.current.version})`}
                                  values={qualitySeries}
                                  unit="%"
                                  color="var(--success)"
                                  minBound={0}
                                  maxBound={100}
                                />
                              )}
                            </div>
                          )}

                          <small>
                            {coach
                              ? `Measured with ${group.current.version} · ${summary.rejectedReps} rejected cycles`
                              : `Rule ${group.current.version} · missing values stay unavailable`}
                          </small>
                          {!coach && trend.hasCameraScores && (
                            <details className={s.cameraDetails}>
                              <summary>Historical camera estimates</summary>
                              <p className="microcopy">
                                Quality {number(summary.quality, ' /100')} · Range{' '}
                                {number(summary.range, '°')} · Tempo {number(summary.tempo, 's')}
                              </p>
                            </details>
                          )}
                          {!!group.earlier.length && (
                            <details className="exercise-progress-earlier">
                              <summary>Earlier rule versions</summary>
                              {group.earlier.map((entry) => (
                                <p key={entry.version}>
                                  {entry.version}: {entry.summary.reps} reps ·{' '}
                                  {number(entry.summary.quality, ' /100')} quality ·{' '}
                                  {number(entry.summary.range, '°')} range
                                </p>
                              ))}
                            </details>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <EmptyState
                  title={
                    cohort
                      ? 'No trainee sets in this period.'
                      : 'Your next set starts your progress.'
                  }
                  text={
                    cohort
                      ? 'Saved trainee workouts appear here after training. Select another period or review an individual trainee.'
                      : 'Saved workout details appear here after training. Enable saved history in practice, or join a live class with consent.'
                  }
                  action={
                    !cohort ? (
                      <button className="button lime" onClick={onPractice}>
                        Open practice
                      </button>
                    ) : undefined
                  }
                />
              ))}
          </>
        )}

        {tab === 'records' && (
          <>
            {sets.length ? (
              <section className="panel">
                <SectionTitle
                  title="Recent workout sets"
                  detail={`Showing ${Math.min(visibleRecords, filteredRecordSets.length)} of ${recordSourceFilter === 'all' ? totals.sets : filteredRecordSets.length} ${recordSourceFilter === 'all' ? 'records in this view' : `loaded ${SOURCE_META[recordSourceFilter].shortLabel.toLowerCase()} records`} · ${timeZone}`}
                />
                {sourceStats.hasMixedSources && (
                  <div className={s.chipBar}>
                    <div className={s.chipGroup} role="group" aria-label="Filter records by source">
                      {(
                        [
                          ['all', 'All loaded', recordSourceCounts.all],
                          ['camera', 'Camera beta', recordSourceCounts.camera],
                          ['manual', 'Manual & timed', recordSourceCounts.manual],
                          ['legacy', 'Legacy', recordSourceCounts.legacy],
                        ] as const
                      )
                        .filter(([id, , count]) => id === 'all' || count > 0)
                        .map(([id, label, count]) => (
                          <button
                            key={id}
                            type="button"
                            className={s.chip}
                            aria-pressed={recordSourceFilter === id}
                            onClick={() => {
                              setRecordSourceFilter(id);
                              setVisibleRecords(50);
                            }}
                          >
                            {label} <span className={s.chipCount}>{count}</span>
                          </button>
                        ))}
                    </div>
                    {isPartialWindow && (
                      <span className="microcopy">Filters loaded records only</span>
                    )}
                  </div>
                )}
                <div className="workout-record-list">
                  {filteredRecordSets.slice(0, visibleRecords).map((set) => (
                    <WorkoutRecord
                      key={set.id}
                      set={set}
                      date={`${dateLabel(set.endedAt)} · ${timeLabel(set.endedAt)}`}
                      coach={coach}
                      onCorrected={() => setHistoryRevision((n) => n + 1)}
                    />
                  ))}
                  {!filteredRecordSets.length && (
                    <p className="microcopy">No loaded records match this measurement source.</p>
                  )}
                </div>
                {filteredRecordSets.length > visibleRecords && (
                  <button
                    className="button outline"
                    onClick={() => setVisibleRecords((count) => count + 50)}
                  >
                    Show more exercise records
                  </button>
                )}
                {history?.nextCursor && (
                  <button
                    className="button outline"
                    disabled={historyBusy}
                    onClick={async () => {
                      setHistoryBusy(true);
                      try {
                        const page = await fetchJson<HistoryPage>(
                          `/api/workout-history?${historyQuery}&cursor=${encodeURIComponent(history.nextCursor!)}`,
                        );
                        if (latestHistoryKey.current !== historyKey) return;
                        setHistory((current) =>
                          current
                            ? {
                                ...current,
                                records: [...current.records, ...page.records],
                                nextCursor: page.nextCursor,
                              }
                            : current,
                        );
                        setVisibleRecords((n) => n + 50);
                      } catch {
                        if (latestHistoryKey.current === historyKey)
                          setHistoryError('More records could not load. Please retry.');
                      } finally {
                        if (latestHistoryKey.current === historyKey) setHistoryBusy(false);
                      }
                    }}
                  >
                    Load older exercise records
                  </button>
                )}
              </section>
            ) : (
              <EmptyState
                title={
                  cohort ? 'No trainee sets in this period.' : 'Your next set starts your progress.'
                }
                text={
                  cohort
                    ? 'Saved trainee workouts appear here after training. Select another period or review an individual trainee.'
                    : 'Saved workout details appear here after training. Enable saved history in practice, or join a live class with consent.'
                }
                action={
                  !cohort ? (
                    <button className="button lime" onClick={onPractice}>
                      Open practice
                    </button>
                  ) : undefined
                }
              />
            )}
            {!!legacy.length && (
              <section className="panel">
                <SectionTitle
                  title="Earlier session summaries"
                  detail="Legacy totals are kept separately from detailed sets"
                />
                <div className="legacy-summary">
                  <span>
                    <CalendarDays size={16} />
                    {legacy.length} completed sessions
                  </span>
                  <span>
                    {legacy.reduce(
                      (total, item) =>
                        total +
                        item.participants
                          .filter((person) => client === 'all' || person.id === client)
                          .reduce((sum, person) => sum + (person.summary?.totalReps ?? 0), 0),
                      0,
                    )}{' '}
                    reported reps
                  </span>
                  <span>
                    {legacy.reduce(
                      (total, item) =>
                        total +
                        item.participants
                          .filter((person) => client === 'all' || person.id === client)
                          .reduce(
                            (sum, person) => sum + (person.summary?.totalHoldSeconds ?? 0),
                            0,
                          ),
                      0,
                    )}{' '}
                    seconds held
                  </span>
                </div>
              </section>
            )}
          </>
        )}
      </div>
      <p className="microcopy">
        Camera scores estimate visible movement (beta). Manual and timed sets stay separated from
        camera records and older untagged history. Missing measurements stay unavailable. History
        totals include every matching saved set. Load more to browse earlier records.
      </p>
    </div>
  );
}

function WorkoutRecord({
  set,
  date,
  coach,
  onCorrected,
}: {
  set: WorkoutSetView;
  date: string;
  coach: boolean;
  onCorrected?: () => void;
}) {
  const [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const hold = set.targetUnit === 'seconds' || isHoldExercise(set.exercise);
  const src = classifySource(set);
  return (
    <article className="workout-record">
      <div>
        <strong>{set.exerciseLabel ?? exerciseName(set.exercise)}</strong>
        <span className={s.recordMeta}>
          <span>
            {coach ? `${set.userName} · ` : ''}
            {set.classTitle ?? 'Practice'} · {date}
          </span>
          <span className={s.sourceTag} data-source={src}>
            {sourceBadgeText(set)}
          </span>
          {set.correction && <span className={s.correctedTag}>Corrected</span>}
        </span>
      </div>
      <div>
        <strong>{hold ? `${Math.round(set.holdMs / 1000)}s` : `${set.reps} reps`}</strong>
        <span>
          Set {set.setNumber} · target {set.target}
          {hold ? 's' : ' reps'}
        </span>
      </div>
      <div>
        <strong>
          {src === 'manual'
            ? 'Reported'
            : showsRepTempo(set.ruleVersion)
              ? `${number(set.repSeconds, 's')}`
              : number(hold ? set.formScore : set.qualityScore, ' /100')}
        </strong>
        <span>
          {src === 'manual'
            ? 'Manual tracking'
            : showsRepTempo(set.ruleVersion)
              ? 'Rep tempo'
              : hold
                ? 'Form estimate'
                : 'Rep quality'}
        </span>
      </div>
      <span className={`pill ${set.completed ? 'target-complete' : ''}`}>
        {set.completed ? 'Target reached' : 'Finished early'}
      </span>
      <details className="workout-record-details">
        <summary>Exercise record details</summary>
        <p>
          Active {number(set.activeMs / 1000)}s · tracked {number(set.trackedMs / 1000)}s · form{' '}
          {number(set.formScore, ' /100')}
        </p>
        <p>
          Range {number(set.rangeDegrees, '°')} · rep tempo {number(set.repSeconds, 's')} · load{' '}
          {number(set.loadKg, 'kg')}
        </p>
        <p>
          Source: {SOURCE_META[src].label} · {set.ruleVersion} · Missing measurements remain
          unavailable.
        </p>
        {set.armMode && (
          <p>
            {limbModeLabel(set.exercise, set.armMode)} · Left {set.arms?.left.reps ?? '—'} · Right{' '}
            {set.arms?.right.reps ?? '—'}
          </p>
        )}
        <p>Load basis: {set.loadBasis ?? 'unspecified · excluded from volume estimates'}</p>
        {set.correction && (
          <p>
            Corrected result · {set.correction.reason}. Original measurements (
            {set.originalReps ?? set.reps} reps) are retained.
          </p>
        )}
        <button className="text-link" onClick={() => setEditing(!editing)}>
          {editing ? 'Cancel correction' : 'Correct this result'}
        </button>
        {editing && (
          <form
            className="workout-correction-form"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              setBusy(true);
              setMessage('');
              try {
                await fetchJson('/api/workout-sets/corrections', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    clientId: crypto.randomUUID(),
                    setId: set.id,
                    reps: hold ? 0 : Number(form.get('amount')),
                    holdMs: hold ? Math.round(Number(form.get('amount')) * 1000) : 0,
                    reason: form.get('reason'),
                  }),
                });
                setEditing(false);
                setMessage('Correction saved.');
                onCorrected?.();
              } catch (error) {
                setMessage(error instanceof Error ? error.message : 'Correction could not save.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              {hold ? 'Seconds' : 'Repetitions'}
              <input
                name="amount"
                type="number"
                min={0}
                max={hold ? Math.floor(set.activeMs / 1000) : 500}
                defaultValue={hold ? Math.floor(set.holdMs / 1000) : set.reps}
                required
              />
            </label>
            <label>
              Reason
              <input name="reason" minLength={5} maxLength={400} required />
            </label>
            <button className="button outline" disabled={busy}>
              Save correction
            </button>
          </form>
        )}
        {message && <p role="status">{message}</p>}
      </details>
    </article>
  );
}

export function ClientCoaching({
  client,
  data,
  onSave,
  busy,
  onProgress,
}: {
  client: ClientView;
  data: WorkspaceData;
  onSave: (data: Record<string, unknown>) => Promise<unknown>;
  busy: boolean;
  onProgress: () => void;
}) {
  const { dateLabel } = useTimeFormat();
  const assignment = data.assignments.find((item) => item.userId === client.id),
    entries = [
      ...new Map(
        [
          ...(client.latestCheckIn ? [client.latestCheckIn] : []),
          ...data.checkIns.filter((item) => item.userId === client.id),
        ].map((entry) => [entry.id, entry]),
      ).values(),
    ].slice(0, 5);
  const insight = traineeInsight(data, client);
  const [message, setMessage] = useState('');
  return (
    <div className="client-coaching">
      <div className={s.coachingCards}>
        <div className={s.coachingCard}>
          <span className={s.coachingCardHead}>
            <CheckCircle2 size={14} aria-hidden="true" /> 7-day completed sets
          </span>
          <strong>{insight.completedSetsThisWeek}</strong>
        </div>
        <div className={s.coachingCard}>
          <span className={s.coachingCardHead}>
            <Timer size={14} aria-hidden="true" /> Last saved activity
          </span>
          <strong>{insight.lastTrainingAt ? dateLabel(insight.lastTrainingAt) : 'None yet'}</strong>
        </div>
        <div className={s.coachingCard}>
          <span className={s.coachingCardHead}>
            <Activity size={14} aria-hidden="true" /> Check-in (24h)
          </span>
          <strong>
            {insight.recentCheckIn
              ? `E ${insight.recentCheckIn.energy}/5 · S ${insight.recentCheckIn.soreness}/5`
              : 'Not reported'}
          </strong>
        </div>
      </div>
      <button className="button outline" onClick={onProgress}>
        View training progress
      </button>
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            await onSave({
              action: 'assignPlan',
              userId: client.id,
              planId: form.get('planId') || null,
            });
            setMessage('Assignment saved.');
          } catch {
            setMessage('');
          }
        }}
      >
        <label>
          Assigned workout plan
          <select name="planId" defaultValue={assignment?.planId ?? ''}>
            <option value="">No assignment</option>
            {data.plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </label>
        <button className="button outline" disabled={busy}>
          Save assignment
        </button>
      </form>
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            await onSave({ action: 'coachNote', userId: client.id, note: form.get('note') });
            setMessage('Private coach note saved.');
          } catch {
            setMessage('');
          }
        }}
      >
        <label>
          Private coach notes
          <textarea name="note" defaultValue={client.coachNote ?? ''} maxLength={2000} rows={3} />
        </label>
        <p className="microcopy">Visible only to you. Trainees cannot read this note.</p>
        <button className="button outline" disabled={busy}>
          Save coach note
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      <h3>Recent check-ins</h3>
      {entries.length ? (
        entries.map((entry) => (
          <article className="client-check-in" key={entry.id}>
            <div className={s.checkInRowHead}>
              <strong>{dateLabel(entry.createdAt)}</strong>
              <div className={s.checkInDots}>
                <span className={s.checkInMetricPair}>
                  Energy {entry.energy}/5
                  <DotScale
                    value={entry.energy}
                    label="Energy"
                    tone={entry.energy >= 4 ? 'good' : entry.energy <= 2 ? 'alert' : 'warn'}
                  />
                </span>
                <span className={s.checkInMetricPair}>
                  Soreness {entry.soreness}/5
                  <DotScale
                    value={entry.soreness}
                    label="Soreness"
                    tone={entry.soreness >= 4 ? 'alert' : entry.soreness === 3 ? 'warn' : 'good'}
                  />
                </span>
              </div>
            </div>
            <span>
              {entry.effort ? `Effort ${entry.effort}/10` : ''}
              {entry.sleepHours !== null
                ? `${entry.effort ? ' · ' : ''}${entry.sleepHours}h sleep`
                : ''}
              {entry.bodyweightKg !== null
                ? `${entry.effort || entry.sleepHours !== null ? ' · ' : ''}${entry.bodyweightKg}kg`
                : ''}
            </span>
            {journalSummary(entry.journal) && <span>{journalSummary(entry.journal)}</span>}
            {entry.note && <p>{entry.note}</p>}
          </article>
        ))
      ) : (
        <p className="microcopy">This client has not shared a check-in yet.</p>
      )}
    </div>
  );
}
