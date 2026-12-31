'use client';
/**
 * Coach view: pick a finished session and a trainee to see their detailed report, then
 * share it by email or WhatsApp, or assign the corrective plan. The sample workspace builds
 * reports locally from its sample sets; signed-in coaches load them from the API.
 */
import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Flame, Timer, Trophy, Activity, Dumbbell, Repeat } from 'lucide-react';
import type { WorkspaceData } from '@/lib/types';
import {
  buildSessionReport,
  sessionReportText,
  type ReportSet,
  type SessionReport,
} from '@/lib/session-report';
import type { ExerciseDefinition } from '@/lib/exercise-library';
import { apiCommand, fetchJson } from '@/lib/client';
import { sampleSessionSets } from '@/lib/demo-reports';
import { EmptyState, PageHeading } from './ui';
import {
  CorrectivePlanCard,
  ExerciseBreakdown,
  Highlights,
  ScoreRing,
  ShareBar,
  Stat,
} from './report-card';
import { useTimeFormat } from './time-provider';
import s from './reports.module.css';

type Loaded = {
  report: SessionReport;
  studioName: string;
  canShare: boolean;
  phone: string | null;
  emailEnabled: boolean;
  customExercises: ExerciseDefinition[];
};

const signed = (n: number, unit = '') => `${n >= 0 ? '+' : ''}${n}${unit}`;

export function SessionReportCard({
  loaded,
  onAssign,
  onEmail,
}: {
  loaded: Loaded;
  onAssign?: () => Promise<void>;
  onEmail?: (note: string) => Promise<void>;
}) {
  const { report } = loaded;
  const [assignState, setAssignState] = useState('');
  const { dateLabel, timeLabel } = useTimeFormat();
  const date = report.startedAt
    ? `${dateLabel(report.startedAt)}, ${timeLabel(report.startedAt)}`
    : '';
  return (
    <article className={s.card} aria-label={`Session report for ${report.trainee.name}`}>
      <header className={s.hero}>
        <div>
          <span className={s.eyebrow}>Session report</span>
          <h2>{report.trainee.name}</h2>
          <p>
            {report.title} · {date} · Coach {report.coachName}
          </p>
          <p>{report.headline}</p>
        </div>
        <ScoreRing value={report.scores.overall} label={report.grade} />
      </header>
      <div className={s.body}>
        <div className={s.stats}>
          <Stat value={`${report.activeMinutes}`} label="active minutes" />
          <Stat
            value={`~${report.calories.kcal}`}
            label={`kcal burned (est., ${report.calories.basis === 'check-in' ? `${report.calories.bodyweightKg} kg` : 'avg. weight'})`}
          />
          <Stat
            value={`${report.totals.completedSets}/${report.totals.sets}`}
            label="sets complete"
          />
          <Stat
            value={`${report.totals.reps}`}
            label="reps counted"
            delta={
              report.progress
                ? {
                    text: `${signed(report.progress.amountDelta)} vs last session`,
                    down: report.progress.amountDelta < 0,
                  }
                : null
            }
          />
          {report.totals.holdSeconds > 0 && (
            <Stat value={`${report.totals.holdSeconds}s`} label="holds & timed drills" />
          )}
          {/* The counting assistant's form estimate is for the coach. */}
          {loaded.canShare && (
            <Stat
              value={report.scores.form === null ? '—' : `${report.scores.form}%`}
              label="form estimate"
              delta={
                report.progress?.formDelta != null
                  ? {
                      text: `${signed(report.progress.formDelta, ' pts')} vs last`,
                      down: report.progress.formDelta < 0,
                    }
                  : null
              }
            />
          )}
          <Stat value={`${report.scores.completion}%`} label="of target done" />
        </div>
        {report.readiness && (
          <p className={s.fine}>
            Readiness before the session: energy {report.readiness.energy}/5 · soreness{' '}
            {report.readiness.soreness}/5
            {report.readiness.sleepHours !== null
              ? ` · ${report.readiness.sleepHours} h sleep`
              : ''}
          </p>
        )}
        <section className={s.section}>
          <h3>Performance by exercise</h3>
          <ExerciseBreakdown exercises={report.exercises} />
        </section>
        <Highlights strengths={report.strengths} weaknesses={report.weaknesses} />
        <CorrectivePlanCard
          plan={report.corrective}
          custom={loaded.customExercises}
          actions={
            onAssign && (
              <>
                <button
                  type="button"
                  className="button lime"
                  onClick={async () => {
                    setAssignState('Assigning…');
                    try {
                      await onAssign();
                      setAssignState('Corrective plan assigned to the trainee.');
                    } catch (error) {
                      setAssignState(
                        error instanceof Error ? error.message : 'Could not assign the plan.',
                      );
                    }
                  }}
                >
                  <Dumbbell size={16} /> Assign as next workout
                </button>
                <span role="status" aria-live="polite" className={s.fine}>
                  {assignState}
                </span>
              </>
            )
          }
        />
        <p className={s.fine}>
          Calories are estimated from active time, movement type and bodyweight.
          {loaded.canShare
            ? ' Form and range come from the counting assistant (beta); check them against the video. They are not a medical assessment.'
            : ' Scores are coaching estimates, not a medical assessment.'}
        </p>
        {loaded.canShare && (
          <ShareBar
            text={sessionReportText(report, loaded.studioName)}
            phone={loaded.phone}
            emailEnabled={loaded.emailEnabled}
            onEmail={onEmail}
          />
        )}
      </div>
    </article>
  );
}

export function SessionReports({
  workspace,
  initialClassId,
}: {
  workspace: WorkspaceData;
  initialClassId?: string | null;
}) {
  const { dateLabel } = useTimeFormat();
  const finished = useMemo(
    () =>
      workspace.classes
        .filter((c) => c.status === 'completed' && c.participants.length)
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
        .slice(0, 40),
    [workspace.classes],
  );
  const [classId, setClassId] = useState<string | null>(
    initialClassId && finished.some((c) => c.id === initialClassId)
      ? initialClassId
      : (finished[0]?.id ?? null),
  );
  const session = finished.find((c) => c.id === classId) ?? null;
  // The chosen trainee per session; the first participant until one is picked.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const userId = session ? (picked[session.id] ?? session.participants[0]?.id ?? null) : null;
  const setUserId = (id: string) => session && setPicked((p) => ({ ...p, [session.id]: id }));
  const key = session && userId ? `${session.id}:${userId}` : '';
  // Sample workspace: built locally from sample sets, no request.
  const demoLoaded = ((): Loaded | null => {
    if (!workspace.demo || !session || !userId) return null;
    const index = session.participants.findIndex((p) => p.id === userId);
    const saved = workspace.workoutSets.filter(
      (set) => set.classId === session.id && set.userId === userId,
    ) as ReportSet[];
    const sets = saved.length ? saved : sampleSessionSets(session, index);
    const previous = finished.find(
      (c) => c.startsAt < session.startsAt && c.participants.some((p) => p.id === userId),
    );
    const trainee = session.participants[index];
    return {
      report: buildSessionReport({
        title: session.title,
        coachName: session.coachName,
        trainee: { id: trainee.id, name: trainee.name },
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        sets,
        previousSets: previous ? sampleSessionSets(previous, index, -0.06) : [],
        checkIn: {
          energy: 4,
          soreness: 2,
          sleepHours: 7,
          bodyweightKg: 64 + index * 6,
          createdAt: session.startsAt,
        },
        customExercises: workspace.customExercises,
      }),
      studioName: workspace.studio?.name ?? 'Geez Squad',
      canShare: true,
      phone: null,
      emailEnabled: false,
      customExercises: workspace.customExercises ?? [],
    };
  })();
  // Signed-in: fetched per session and trainee; results are keyed so a stale one never shows.
  const [fetched, setFetched] = useState<{ key: string; data?: Loaded; error?: string } | null>(
    null,
  );
  useEffect(() => {
    if (workspace.demo || !key || !session || !userId) return;
    const controller = new AbortController();
    fetchJson<Loaded>(
      `/api/session-reports?classId=${encodeURIComponent(session.id)}&userId=${encodeURIComponent(userId)}`,
      { signal: controller.signal },
    )
      .then((data) => setFetched({ key, data }))
      .catch((err) => {
        if (!controller.signal.aborted)
          setFetched({
            key,
            error: err instanceof Error ? err.message : 'Could not load the report.',
          });
      });
    return () => controller.abort();
  }, [workspace.demo, key, session, userId]);
  const current = fetched?.key === key ? fetched : null;
  const loaded = workspace.demo ? demoLoaded : (current?.data ?? null);
  const error = workspace.demo ? '' : (current?.error ?? '');

  if (!finished.length)
    return (
      <>
        <PageHeading
          eyebrow="AFTER EVERY SESSION"
          title="Session reports"
          text="Finish a 1-on-1 or small-squad session and each trainee’s detailed report appears here."
        />
        <EmptyState
          title="No finished sessions yet."
          text="Reports include performance, estimated calories, progress, form, weak spots and a corrective plan you can share by email or WhatsApp."
        />
      </>
    );

  return (
    <>
      <PageHeading
        eyebrow="AFTER EVERY SESSION"
        title="Session reports"
        text="Performance, estimated calories, progress, form and weak spots for each trainee, with a corrective plan to assign or share."
      />
      <div className={s.layout}>
        <nav className={s.picker} aria-label="Choose a session report">
          <div className={s.pickerGroup}>
            <h3>
              <ClipboardList size={14} aria-hidden="true" /> Finished sessions
            </h3>
            <div className={s.pickerList}>
              {finished.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={s.pickerButton}
                  aria-pressed={c.id === classId}
                  onClick={() => setClassId(c.id)}
                >
                  <span>
                    {c.title}
                    <small>
                      {dateLabel(c.startsAt)} ·{' '}
                      {c.participants.length === 1 ? '1-on-1' : `${c.participants.length} trainees`}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          </div>
          {session && session.participants.length > 1 && (
            <div className={s.pickerGroup}>
              <h3>Trainees</h3>
              <div className={s.pickerList}>
                {session.participants.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={s.pickerButton}
                    aria-pressed={p.id === userId}
                    onClick={() => setUserId(p.id)}
                  >
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </nav>
        <div>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          {!loaded && !error && (
            <div className={s.empty} role="status">
              <Activity size={20} aria-hidden="true" /> Building the report…
            </div>
          )}
          {loaded && (
            <SessionReportCard
              loaded={loaded}
              onAssign={
                workspace.demo
                  ? async () => {
                      throw new Error('Sample mode: sign in to assign plans.');
                    }
                  : async () => {
                      const result = await apiCommand({
                        action: 'savePlan',
                        name: `${loaded.report.trainee.name.slice(0, 40)} · Corrective`,
                        description: loaded.report.corrective.summary.slice(0, 400),
                        blocks: loaded.report.corrective.blocks.map(({ id, ...block }) => ({
                          ...block,
                          id,
                        })),
                      });
                      await apiCommand({
                        action: 'assignPlan',
                        userId: loaded.report.trainee.id,
                        planId: (result as { id: string }).id,
                      });
                    }
              }
              onEmail={
                workspace.demo
                  ? undefined
                  : async (note) => {
                      const response = await fetch('/api/session-reports', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'email',
                          classId: session!.id,
                          userId,
                          note: note || undefined,
                        }),
                      });
                      if (!response.ok) {
                        const body = (await response.json().catch(() => ({}))) as {
                          error?: string;
                        };
                        throw new Error(body.error || 'Email failed. Please retry.');
                      }
                    }
              }
            />
          )}
          <p className={`${s.fine} ${s.legend}`}>
            <Flame size={12} aria-hidden="true" /> Estimates ·{' '}
            <Timer size={12} aria-hidden="true" /> active time ·{' '}
            <Trophy size={12} aria-hidden="true" /> overall = completion, form and quality ·{' '}
            <Repeat size={12} aria-hidden="true" /> partial-range reps are counted
          </p>
        </div>
      </div>
    </>
  );
}
