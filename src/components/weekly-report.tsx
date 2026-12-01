'use client';
/**
 * Weekly progress report: the trainee's own (with "Practice" for each corrective drill), or an
 * assigned trainee's for their coach (assign the corrective plan, email or WhatsApp it). Only
 * a coach or an admin can email a progress report; the server enforces it too. The sample workspace builds it locally from sample sets.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Dumbbell } from 'lucide-react';
import type { WorkspaceData } from '@/lib/types';
import {
  buildWeeklyReport,
  weeklyReportText,
  type ReportSet,
  type WeeklyReport,
} from '@/lib/session-report';
import type { ExerciseDefinition } from '@/lib/exercise-library';
import { apiCommand, fetchJson } from '@/lib/client';
import { sampleWeekSets } from '@/lib/demo-reports';
import { PageHeading } from './ui';
import {
  CorrectivePlanCard,
  ExerciseBreakdown,
  Highlights,
  ScoreRing,
  ShareBar,
  Stat,
} from './report-card';
import s from './reports.module.css';

const noopSubscribe = () => () => {};

type Loaded = {
  report: WeeklyReport;
  studioName: string;
  emailEnabled: boolean;
  customExercises: ExerciseDefinition[];
};

const change = (now: number, before: number, unit = '') =>
  before || now
    ? {
        text: `${now - before >= 0 ? '+' : ''}${Math.round((now - before) * 10) / 10}${unit} vs last week`,
        down: now < before,
      }
    : null;

export function WeeklyProgress({
  workspace,
  userId,
  onPractice,
}: {
  workspace: WorkspaceData;
  userId?: string | null;
  onPractice?: (exercise: string) => void;
}) {
  const coachView = !!userId && userId !== workspace.user.id;
  const target = coachView ? userId! : workspace.user.id;
  const clients = workspace.clients;
  const [assignState, setAssignState] = useState('');
  // After hydration only: the sample report depends on the current time.
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const demoLoaded = useMemo((): Loaded | null => {
    if (!workspace.demo || !hydrated) return null;
    const index = clients.findIndex((c) => c.id === target);
    const saved = workspace.workoutSets.filter((set) => set.userId === target) as ReportSet[];
    return {
      report: buildWeeklyReport({
        trainee: {
          id: target,
          name: clients[index]?.name ?? workspace.user.name ?? 'Geez Squad member',
        },
        sets: saved.length ? saved : sampleWeekSets(Math.max(0, index)),
        checkIns: workspace.checkIns.filter((c) => c.userId === target),
        now: new Date(),
        timeZone: 'Asia/Kolkata',
        customExercises: workspace.customExercises,
      }),
      studioName: workspace.studio?.name ?? 'Geez Squad',
      emailEnabled: false,
      customExercises: workspace.customExercises ?? [],
    };
  }, [workspace, hydrated, clients, target]);
  const [fetched, setFetched] = useState<{ key: string; data?: Loaded; error?: string } | null>(
    null,
  );
  useEffect(() => {
    if (workspace.demo) return;
    const controller = new AbortController();
    fetchJson<Loaded>(
      `/api/weekly-report${coachView ? `?userId=${encodeURIComponent(target)}` : ''}`,
      { signal: controller.signal },
    )
      .then((data) => setFetched({ key: target, data }))
      .catch((err) => {
        if (!controller.signal.aborted)
          setFetched({
            key: target,
            error: err instanceof Error ? err.message : 'Could not load the weekly report.',
          });
      });
    return () => controller.abort();
  }, [target, coachView, workspace.demo]);
  const current = fetched?.key === target ? fetched : null;
  const loaded = workspace.demo ? demoLoaded : (current?.data ?? null);
  const error = workspace.demo ? '' : (current?.error ?? '');

  const report = loaded?.report;
  const consistency = report ? Math.round((report.consistency.activeDays / 7) * 100) : 0;
  return (
    <>
      <PageHeading
        eyebrow={coachView ? 'TRAINEE PROGRESS' : 'YOUR WEEK'}
        title={coachView && report ? `${report.trainee.name}’s week` : 'Weekly progress'}
        text="Sessions, improvements, weak spots and a corrective workout built from your last seven days."
      />
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {!report && !error && (
        <div className={s.empty} role="status">
          Building the weekly report…
        </div>
      )}
      {report && loaded && (
        <article className={s.card} aria-label="Weekly progress report">
          <header className={s.hero}>
            <div>
              <span className={s.eyebrow}>
                {report.weekStart} – {report.weekEnd}
              </span>
              <h2>{report.headline}</h2>
              <p>
                {report.consistency.activeDays} active{' '}
                {report.consistency.activeDays === 1 ? 'day' : 'days'} ·{' '}
                {report.consistency.streakDays}-day streak
              </p>
            </div>
            <ScoreRing value={consistency} label="consistency" />
          </header>
          <div className={s.body}>
            <div className={s.stats}>
              <Stat
                value={`${report.thisWeek.sessions}`}
                label="sessions"
                delta={change(report.thisWeek.sessions, report.lastWeek.sessions)}
              />
              <Stat
                value={`${report.thisWeek.activeMinutes}`}
                label="active minutes"
                delta={change(report.thisWeek.activeMinutes, report.lastWeek.activeMinutes)}
              />
              <Stat
                value={`~${report.thisWeek.kcal}`}
                label="kcal burned (est.)"
                delta={change(report.thisWeek.kcal, report.lastWeek.kcal)}
              />
              <Stat
                value={`${report.thisWeek.reps}`}
                label="reps"
                delta={change(report.thisWeek.reps, report.lastWeek.reps)}
              />
              {/* The counting assistant's form estimate is for the coach. */}
              {coachView && (
                <Stat
                  value={report.thisWeek.form === null ? '—' : `${report.thisWeek.form}%`}
                  label="form estimate"
                  delta={
                    report.thisWeek.form !== null && report.lastWeek.form !== null
                      ? change(report.thisWeek.form, report.lastWeek.form, ' pts')
                      : null
                  }
                />
              )}
              {report.checkIns.count > 0 && (
                <Stat
                  value={
                    report.checkIns.sleepHours === null ? '—' : `${report.checkIns.sleepHours} h`
                  }
                  label={`avg sleep · ${report.checkIns.count} check-ins`}
                />
              )}
            </div>
            {report.logbook && (
              <section className={s.section} aria-labelledby="week-logbook">
                <h3 id="week-logbook">Coached sessions</h3>
                <div className={s.stats}>
                  <Stat
                    value={`${report.logbook.sessions}`}
                    label={`sessions · ${report.logbook.online} online`}
                    delta={change(report.logbook.sessions, report.logbook.lastWeekSessions)}
                  />
                  <Stat value={`${report.logbook.minutes}`} label="minutes" />
                  <Stat value={`~${report.logbook.kcal}`} label="kcal burned (est.)" />
                  <Stat value={`${report.logbook.mobilityMinutes}`} label="mobility minutes" />
                </div>
                {report.logbook.top.length > 0 && (
                  <p className={s.fine}>
                    Most worked:{' '}
                    {report.logbook.top
                      .map((item) => `${item.name} (${item.sets} sets)`)
                      .join(', ')}
                  </p>
                )}
              </section>
            )}
            {report.nutrition && (
              <section className={s.section} aria-labelledby="week-food">
                <h3 id="week-food">Food</h3>
                <div className={s.stats}>
                  <Stat value={`${report.nutrition.daysLogged}/7`} label="days logged" />
                  <Stat
                    value={report.nutrition.avgKcal === null ? '—' : `~${report.nutrition.avgKcal}`}
                    label={
                      report.nutrition.targetKcal
                        ? `kcal a day · target ${report.nutrition.targetKcal}`
                        : 'kcal a day'
                    }
                  />
                  <Stat
                    value={
                      report.nutrition.avgProtein === null
                        ? '—'
                        : `${report.nutrition.avgProtein} g`
                    }
                    label={
                      report.nutrition.targetProtein
                        ? `protein a day · aim ${report.nutrition.targetProtein} g`
                        : 'protein a day'
                    }
                  />
                </div>
                {report.nutrition.insights.length > 0 && (
                  <ul className={s.list}>
                    {report.nutrition.insights.map((text) => (
                      <li key={text} className={s.good}>
                        {text}
                      </li>
                    ))}
                  </ul>
                )}
                {report.nutrition.coachLogged > 0 && (
                  <p className={s.fine}>
                    {report.nutrition.coachLogged} of these entries were logged by the coach.
                  </p>
                )}
              </section>
            )}
            <section className={s.section}>
              <h3>This week by exercise</h3>
              <ExerciseBreakdown exercises={report.exercises} />
            </section>
            <Highlights
              strengths={report.improvements}
              strengthsTitle="Improvements"
              weaknesses={report.weaknesses}
            />
            <CorrectivePlanCard
              plan={report.corrective}
              custom={loaded.customExercises}
              onPractice={coachView ? undefined : onPractice}
              actions={
                coachView && !workspace.demo ? (
                  <>
                    <button
                      type="button"
                      className="button lime"
                      onClick={async () => {
                        setAssignState('Assigning…');
                        try {
                          const result = await apiCommand({
                            action: 'savePlan',
                            name: `${report.trainee.name.slice(0, 40)} · Weekly corrective`,
                            description: report.corrective.summary.slice(0, 400),
                            blocks: report.corrective.blocks,
                          });
                          await apiCommand({
                            action: 'assignPlan',
                            userId: target,
                            planId: (result as { id: string }).id,
                          });
                          setAssignState('Corrective plan assigned.');
                        } catch (err) {
                          setAssignState(
                            err instanceof Error ? err.message : 'Could not assign the plan.',
                          );
                        }
                      }}
                    >
                      <Dumbbell size={16} /> Assign as next workout
                    </button>
                    <span className={s.fine} role="status" aria-live="polite">
                      {assignState}
                    </span>
                  </>
                ) : undefined
              }
            />
            <p className={s.fine}>
              Calories are estimates from active time, movement type and bodyweight
              {report.nutrition ? '; food values are typical servings' : ''}.
              {coachView
                ? ' Form figures come from the counting assistant (beta) and are not a medical assessment.'
                : ''}
            </p>
            <ShareBar
              text={weeklyReportText(report, loaded.studioName)}
              emailEnabled={loaded.emailEnabled}
              allowNote={false}
              emailLabel="Email to trainee"
              onEmail={
                workspace.demo || !coachView
                  ? undefined
                  : async () => {
                      const response = await fetch('/api/weekly-report', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'email', userId: target }),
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
          </div>
        </article>
      )}
    </>
  );
}
