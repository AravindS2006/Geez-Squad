'use client';
import { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Info,
  Minus,
  Plus,
  RotateCcw,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  INSIGHT_WINDOWS,
  computeCheckInInsights,
  countAnsweredOptional,
  formatSignedDelta,
  isLateCaffeineTime,
  type InsightWindowDays,
} from '@/lib/check-in-insights';
import { checkInAlerts } from '@/lib/check-in-register';
import { fetchJson } from '@/lib/client';
import {
  clockLabel,
  clockMinutes,
  emptyJournal,
  isEmptyJournal,
  journalSummary,
  normalizeJournal,
  type CheckInJournal,
} from '@/lib/daily-check-in';
import type { CheckInView, WorkspaceData } from '@/lib/types';
import { useTimeFormat } from './time-provider';
import styles from './check-in-journal.module.css';

const SUNLIGHT_PRESETS = ['06:00', '07:00', '08:00', '09:00'] as const;
const CAFFEINE_PRESETS = ['10:00', '13:00', '15:00', '18:00'] as const;
const NOTE_PROMPTS = [
  'Slept poorly',
  'Tight or stiff',
  'Travel day',
  'High workload',
  'Recovered well',
] as const;
const NOTE_MAX_LENGTH = 600;

type TrendMetric = 'energy' | 'soreness' | 'sleepHours';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}

function Question({
  label,
  hint,
  children,
  follow = false,
  stack = false,
}: {
  label: string;
  hint?: string;
  children: (labelId: string) => React.ReactNode;
  follow?: boolean;
  /** Lets wide controls drop below the question on phones. */
  stack?: boolean;
}) {
  const id = useId();
  return (
    <div className={`${follow ? styles.follow : styles.question} ${stack ? styles.stack : ''}`}>
      <div className={styles.questionText}>
        <span id={id} className={styles.label}>
          {label}
        </span>
        {hint && <span className={styles.hint}>{hint}</span>}
      </div>
      {children(id)}
    </div>
  );
}

function YesNo({
  labelId,
  value,
  onChange,
}: {
  labelId: string;
  value: boolean | null;
  onChange: (value: boolean | null) => void;
}) {
  return (
    <div className={styles.yesNo} role="group" aria-labelledby={labelId}>
      <button
        type="button"
        className={styles.no}
        aria-pressed={value === false}
        onClick={() => onChange(value === false ? null : false)}
      >
        <X size={16} aria-hidden />
        <span>No</span>
      </button>
      <button
        type="button"
        className={styles.yes}
        aria-pressed={value === true}
        onClick={() => onChange(value === true ? null : true)}
      >
        <Check size={16} aria-hidden />
        <span>Yes</span>
      </button>
    </div>
  );
}

function Stepper({
  labelId,
  value,
  onChange,
  min,
  max,
  step = 1,
  start,
  unit = '',
  clearable = false,
}: {
  labelId: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  step?: number;
  /** First value when the trainee taps a stepper that has no answer yet. */
  start: number;
  unit?: string;
  clearable?: boolean;
}) {
  const move = (direction: 1 | -1) =>
    onChange(
      value === null
        ? start
        : Math.min(max, Math.max(min, Math.round((value + direction * step) * 10) / 10)),
    );
  return (
    <div className={styles.stepper} role="group" aria-labelledby={labelId}>
      <button
        type="button"
        aria-label="Decrease"
        disabled={value !== null && value <= min}
        onClick={() => move(-1)}
      >
        <Minus size={16} aria-hidden />
      </button>
      <output className={value === null ? styles.unset : styles.value} aria-live="polite">
        {value === null ? 'Add' : `${value}${unit}`}
      </output>
      <button
        type="button"
        aria-label="Increase"
        disabled={value !== null && value >= max}
        onClick={() => move(1)}
      >
        <Plus size={16} aria-hidden />
      </button>
      {clearable && value !== null && (
        <button
          type="button"
          className={styles.clearBtn}
          aria-label="Clear answer"
          onClick={() => onChange(null)}
        >
          <X size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}

function TimeSlider({
  label,
  value,
  onChange,
  presets,
  note,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  presets: readonly string[];
  note?: string | null;
}) {
  const id = useId();
  return (
    <div className={styles.time}>
      <div className={styles.timeHead}>
        <label htmlFor={id} className={styles.label}>
          {label}
        </label>
        <span className={styles.clock}>{value}</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={23 * 60 + 45}
        step={15}
        value={clockMinutes(value)}
        aria-valuetext={value}
        onChange={(event) => onChange(clockLabel(Number(event.target.value)))}
      />
      <div className={styles.presets}>
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            className={value === preset ? styles.presetActive : styles.preset}
            aria-pressed={value === preset}
            onClick={() => onChange(preset)}
          >
            {preset}
          </button>
        ))}
      </div>
      {note && <p className={styles.timeNote}>{note}</p>}
    </div>
  );
}

function Scale({
  labelId,
  values,
  value,
  onChange,
  lowLabel,
  highLabel,
}: {
  labelId: string;
  values: number[];
  value: number;
  onChange: (value: number) => void;
  lowLabel: string;
  highLabel: string;
}) {
  return (
    <div className={styles.scaleWrap}>
      <div className={styles.scale} role="radiogroup" aria-labelledby={labelId}>
        {values.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
          >
            {option}
          </button>
        ))}
      </div>
      <div className={styles.scaleAnchors} aria-hidden="true">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}

function toggleNotePhrase(current: string, phrase: string): string {
  const parts = current
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const exists = parts.some((part) => part.toLowerCase() === phrase.toLowerCase());
  if (exists) {
    return parts.filter((part) => part.toLowerCase() !== phrase.toLowerCase()).join(', ');
  }
  const next = current.trim() ? `${current.trim().replace(/[,\s]+$/, '')}, ${phrase}` : phrase;
  return next.length <= NOTE_MAX_LENGTH ? next : current;
}

/**
 * Self-contained historical wellness summary for the signed-in member.
 * Strictly scopes to the member's own entries and never fabricates missing trends.
 */
export function MemberWellnessInsights({
  history,
  userId,
}: {
  history: CheckInView[];
  userId?: string;
}) {
  const { dateLabel } = useTimeFormat();
  const [days, setDays] = useState<InsightWindowDays>(7);
  const [metric, setMetric] = useState<TrendMetric>('energy');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const insights = useMemo(
    () =>
      computeCheckInInsights(history, {
        days,
        allowedUserIds: userId ? [userId] : undefined,
      }),
    [history, days, userId],
  );

  const metricMax = metric === 'sleepHours' ? 12 : 5;
  const activePoint =
    (selectedDay ? insights.daily.find((point) => point.date === selectedDay) : null) ??
    [...insights.daily].reverse().find((point) => point.count > 0) ??
    null;

  const metricValue = (point: (typeof insights.daily)[number]) =>
    metric === 'energy' ? point.energy : metric === 'soreness' ? point.soreness : point.sleepHours;

  const metricLabel = metric === 'energy' ? 'Energy' : metric === 'soreness' ? 'Soreness' : 'Sleep';

  return (
    <div className={styles.insightsBody}>
      <div className={styles.insightsTop}>
        <div className={styles.windowSwitch} role="group" aria-label="Trend window">
          {INSIGHT_WINDOWS.map((option) => (
            <button
              key={option}
              type="button"
              className={days === option ? styles.windowActive : styles.windowBtn}
              aria-pressed={days === option}
              onClick={() => {
                setDays(option);
                setSelectedDay(null);
              }}
            >
              {option}d
            </button>
          ))}
        </div>
        <span className={styles.insightsMeta}>
          {insights.totalCheckIns} {insights.totalCheckIns === 1 ? 'check-in' : 'check-ins'} in{' '}
          {days} days
        </span>
      </div>

      {insights.checkedInToday && (
        <p className={styles.todayNote}>
          <Info size={14} aria-hidden />
          You already checked in earlier today. One report is saved per studio day.
        </p>
      )}

      {insights.truncated && (
        <p className={styles.truncationNote}>
          Showing trends from your latest 100 saved check-ins. Earlier entries may be omitted.
        </p>
      )}

      {!insights.totalCheckIns ? (
        <p className={styles.emptyInsights}>
          No check-ins in the last {days} days yet. Share a couple of reports to see your patterns.
        </p>
      ) : (
        <>
          <div className={styles.kpiGrid}>
            <div className={styles.kpiCard}>
              <span>Energy</span>
              <strong>
                {insights.energy.average === null ? '—' : `${insights.energy.average}/5`}
              </strong>
              <small>
                {insights.deltas.energy.value !== null
                  ? `${formatSignedDelta(insights.deltas.energy.value)} vs prior ${days}d`
                  : `${insights.energy.count} logged`}
              </small>
            </div>
            <div className={styles.kpiCard}>
              <span>Soreness</span>
              <strong>
                {insights.soreness.average === null ? '—' : `${insights.soreness.average}/5`}
              </strong>
              <small>
                {insights.deltas.soreness.value !== null
                  ? `${formatSignedDelta(insights.deltas.soreness.value)} vs prior ${days}d`
                  : `${insights.soreness.count} logged`}
              </small>
            </div>
            <div className={styles.kpiCard}>
              <span>Sleep</span>
              <strong>
                {insights.sleepHours.average === null ? '—' : `${insights.sleepHours.average}h`}
              </strong>
              <small>
                {insights.deltas.sleepHours.value !== null
                  ? `${formatSignedDelta(insights.deltas.sleepHours.value, 'h')} vs prior ${days}d`
                  : `${insights.sleepHours.count} of ${insights.totalCheckIns} logged`}
              </small>
            </div>
            <div className={styles.kpiCard}>
              <span>{insights.bodyweight.count ? 'Bodyweight' : 'Effort'}</span>
              <strong>
                {insights.bodyweight.count
                  ? `${insights.bodyweight.latestKg} kg`
                  : insights.effort.average === null
                    ? '—'
                    : `${insights.effort.average}/10`}
              </strong>
              <small>
                {insights.bodyweight.count
                  ? insights.bodyweight.changeKg !== null
                    ? `${formatSignedDelta(insights.bodyweight.changeKg, ' kg')} across ${insights.bodyweight.count} logs`
                    : `${insights.bodyweight.count} log`
                  : `${insights.effort.count} of ${insights.totalCheckIns} logged`}
              </small>
            </div>
          </div>

          {insights.activeDays >= 2 ? (
            <div className={styles.chartCard}>
              <div className={styles.chartHead}>
                <span className={styles.chartTitle}>Daily {metricLabel.toLowerCase()}</span>
                <div className={styles.metricTabs} role="group" aria-label="Chart metric">
                  {(
                    [
                      ['energy', 'Energy'],
                      ['soreness', 'Soreness'],
                      ['sleepHours', 'Sleep'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={metric === key ? styles.metricActive : styles.metricBtn}
                      aria-pressed={metric === key}
                      onClick={() => setMetric(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.barRow} role="group" aria-label={`Daily ${metricLabel} bars`}>
                {insights.daily.map((point) => {
                  const val = metricValue(point);
                  const heightPct =
                    val === null ? 0 : Math.min(100, Math.max(10, (val / metricMax) * 100));
                  const selected = activePoint?.date === point.date;
                  const formatted =
                    val === null ? 'No report' : metric === 'sleepHours' ? `${val}h` : `${val}/5`;
                  return (
                    <button
                      key={point.date}
                      type="button"
                      className={`${styles.barCol} ${selected ? styles.barSelected : ''}`}
                      aria-label={`${dateLabel(`${point.date}T12:00:00+05:30`)}: ${formatted}`}
                      aria-pressed={selected}
                      onClick={() => setSelectedDay(point.date)}
                    >
                      <span className={styles.barTrack}>
                        {val !== null && (
                          <span
                            className={`${styles.barFill} ${
                              metric === 'soreness'
                                ? styles.barAmber
                                : metric === 'sleepHours'
                                  ? styles.barBlue
                                  : styles.barGreen
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
              {activePoint && (
                <p className={styles.barReadout}>
                  <strong>{dateLabel(`${activePoint.date}T12:00:00+05:30`)}</strong>
                  {' · '}
                  {activePoint.count
                    ? `Energy ${activePoint.energy}/5 · Soreness ${activePoint.soreness}/5${
                        activePoint.sleepHours !== null ? ` · Sleep ${activePoint.sleepHours}h` : ''
                      }`
                    : 'No check-in logged'}
                </p>
              )}
            </div>
          ) : (
            <p className={styles.emptyInsights}>
              Need at least 2 check-in days in this window to plot a trend.
            </p>
          )}

          {insights.sleepEnergyPairing && (
            <p className={styles.pairingNote}>
              <strong>Sleep & energy observation:</strong> on nights with{' '}
              {insights.sleepEnergyPairing.thresholdHours}h+ sleep, your average energy was{' '}
              {insights.sleepEnergyPairing.highSleepEnergy}/5 (n=
              {insights.sleepEnergyPairing.highSleepCount}) vs{' '}
              {insights.sleepEnergyPairing.lowSleepEnergy}/5 (n=
              {insights.sleepEnergyPairing.lowSleepCount}) on shorter nights.{' '}
              <span>Self-reported · not medical advice.</span>
            </p>
          )}

          <div className={styles.lifestyleList}>
            <h4>Habits answered</h4>
            {insights.lifestyle.map((item) => (
              <div className={styles.lifestyleRow} key={item.id}>
                <div className={styles.lifestyleHead}>
                  <span>{item.label}</span>
                  <strong>
                    {item.ratePct === null ? 'Skipped' : `${item.yesCount}/${item.answered} yes`}
                  </strong>
                </div>
                {item.ratePct !== null && (
                  <div className={styles.lifestyleTrack} aria-hidden="true">
                    <div
                      className={
                        item.id === 'stress' || item.id === 'alcohol'
                          ? styles.lifestyleFillWarn
                          : styles.lifestyleFillGood
                      }
                      style={{ width: `${item.ratePct}%` }}
                    />
                  </div>
                )}
                <small>
                  {item.answered ? `${item.ratePct}% of answered` : 'No answers in this window'}
                  {item.skipped ? ` · ${item.skipped} skipped` : ''}
                  {item.detail ? ` · ${item.detail}` : ''}
                </small>
              </div>
            ))}
          </div>

          {!!insights.latestEntries.length && (
            <div className={styles.recentList}>
              <h4>Recent entries</h4>
              {insights.latestEntries.slice(0, 4).map((entry) => {
                const summary = journalSummary(entry.journal);
                return (
                  <article key={entry.id} className={styles.recentItem}>
                    <div className={styles.recentHead}>
                      <strong>{dateLabel(entry.createdAt)}</strong>
                      <span>
                        Energy {entry.energy}/5 · Soreness {entry.soreness}/5
                        {entry.sleepHours !== null ? ` · ${entry.sleepHours}h` : ''}
                        {entry.effort !== null ? ` · Effort ${entry.effort}/10` : ''}
                      </span>
                    </div>
                    {summary && <small>{summary}</small>}
                    {entry.note && <p>{entry.note}</p>}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The trainee's daily check-in: how they feel today and what happened yesterday. */
export function CheckInForm({
  onSave,
  busy,
  onSaved,
  history,
  userId,
}: {
  onSave: (data: Record<string, unknown>) => Promise<unknown>;
  busy: boolean;
  /** Called once the check-in is stored, with the confirmation to show; closes the dialog. */
  onSaved: (message: string) => void;
  /** Optional preloaded own check-ins. When omitted, trends load lazily on demand. */
  history?: CheckInView[];
  /** Optional user ID used to defensively scope `history`. */
  userId?: string;
}) {
  const [energy, setEnergy] = useState(3);
  const [soreness, setSoreness] = useState(0);
  const [sleepHours, setSleepHours] = useState<number | null>(null);
  const [effort, setEffort] = useState<number | null>(null);
  const [bodyweightKg, setBodyweightKg] = useState('');
  const [note, setNote] = useState('');
  const [journal, setJournal] = useState<CheckInJournal>(emptyJournal);
  const [trendsOpen, setTrendsOpen] = useState(false);
  const [loadedHistory, setLoadedHistory] = useState<{
    userId: string;
    checkIns: CheckInView[];
  } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);

  const set = (patch: Partial<CheckInJournal>) =>
    setJournal((current) => ({ ...current, ...patch }));

  const progress = countAnsweredOptional({ sleepHours, effort, journal });
  const hasOptionalInput =
    progress.answered > 0 || bodyweightKg.trim().length > 0 || note.trim().length > 0;

  const previewAlerts = useMemo(() => {
    const normalized = normalizeJournal(journal);
    return checkInAlerts({
      id: 'preview',
      userId: userId ?? 'self',
      userName: '',
      energy,
      soreness,
      effort,
      sleepHours,
      bodyweightKg: bodyweightKg === '' ? null : Number(bodyweightKg),
      note,
      journal: isEmptyJournal(normalized) ? null : normalized,
      createdAt: new Date().toISOString(),
    });
  }, [energy, soreness, effort, sleepHours, bodyweightKg, note, journal, userId]);

  const isDemoPath = typeof window !== 'undefined' && window.location.pathname.startsWith('/demo');

  useEffect(() => {
    if (!trendsOpen || history !== undefined || isDemoPath) return;
    if (loadedHistory && historyRevision === 0) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setHistoryLoading(true);
      setHistoryError('');
    }, 0);
    fetchJson<WorkspaceData>('/api/workspace', { signal: controller.signal })
      .then((result) => {
        setLoadedHistory({
          userId: result.user.id,
          checkIns: result.checkIns.filter((entry) => entry.userId === result.user.id),
        });
        setHistoryLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setHistoryError(
          error instanceof Error ? error.message : 'Your recent trends could not load.',
        );
        setHistoryLoading(false);
      });
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // Only refetch when toggled open or explicitly retried.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trendsOpen, historyRevision, history, isDemoPath]);

  const resolvedHistory = history ?? loadedHistory?.checkIns ?? [];
  const resolvedUserId = userId ?? loadedHistory?.userId;

  const resetOptional = () => {
    setSleepHours(null);
    setEffort(null);
    setBodyweightKg('');
    setNote('');
    setJournal(emptyJournal);
  };

  return (
    <form
      className={styles.journal}
      onSubmit={async (event) => {
        event.preventDefault();
        const answers = normalizeJournal(journal);
        try {
          await onSave({
            action: 'checkIn',
            energy,
            soreness,
            effort,
            sleepHours,
            bodyweightKg: bodyweightKg === '' ? null : Number(bodyweightKg),
            note,
            journal: isEmptyJournal(answers) ? null : answers,
          });
          onSaved('Your check-in is saved.');
        } catch {
          /* The workspace displays the server error beside this form. */
        }
      }}
    >
      <p className={styles.intro}>Share how you feel with your coach.</p>

      <div className={styles.progressBarWrap}>
        <div className={styles.progressHead}>
          <span>
            {progress.answered} of {progress.total} optional questions answered · skipped stay
            unknown
          </span>
          {hasOptionalInput && (
            <button type="button" className={styles.resetBtn} onClick={resetOptional}>
              <RotateCcw size={13} aria-hidden />
              Reset optional
            </button>
          )}
        </div>
        <div className={styles.progressTrack} aria-hidden="true">
          <div
            className={styles.progressFill}
            style={{ width: `${Math.round((progress.answered / progress.total) * 100)}%` }}
          />
        </div>
      </div>

      <details
        className={styles.trendsPanel}
        open={trendsOpen}
        onToggle={(event) => setTrendsOpen(event.currentTarget.open)}
      >
        <summary className={styles.trendsSummary}>
          <span className={styles.trendsTitle}>
            <TrendingUp size={16} aria-hidden />
            Your recent trends (optional)
          </span>
          <ChevronDown size={16} aria-hidden className={styles.chevron} />
        </summary>
        {history === undefined && isDemoPath ? (
          <p className={styles.emptyInsights}>
            Sign in to track 7, 14 and 30-day check-in trends for your own account.
          </p>
        ) : historyLoading ? (
          <p className={styles.emptyInsights} role="status">
            Loading your recent trends…
          </p>
        ) : historyError ? (
          <div className={styles.trendsError} role="alert">
            <span>{historyError}</span>
            <button
              type="button"
              className="text-link"
              onClick={() => setHistoryRevision((count) => count + 1)}
            >
              Retry
            </button>
          </div>
        ) : (
          <MemberWellnessInsights history={resolvedHistory} userId={resolvedUserId} />
        )}
      </details>

      <Section title="Today">
        <Question label="Energy (1–5)" stack>
          {(id) => (
            <Scale
              labelId={id}
              values={[1, 2, 3, 4, 5]}
              value={energy}
              onChange={setEnergy}
              lowLabel="Low"
              highLabel="High"
            />
          )}
        </Question>
        <Question label="Soreness (0–5)" stack>
          {(id) => (
            <Scale
              labelId={id}
              values={[0, 1, 2, 3, 4, 5]}
              value={soreness}
              onChange={setSoreness}
              lowLabel="None"
              highLabel="Very sore"
            />
          )}
        </Question>
      </Section>
      <h3 className={styles.heading}>What happened yesterday?</h3>
      <Section title="Recovery">
        <Question label="How long did you sleep?">
          {(id) => (
            <Stepper
              labelId={id}
              value={sleepHours}
              onChange={setSleepHours}
              min={0}
              max={24}
              step={0.5}
              start={7}
              unit="h"
              clearable
            />
          )}
        </Question>
        <Question label="Workout effort (1–10)">
          {(id) => (
            <Stepper
              labelId={id}
              value={effort}
              onChange={setEffort}
              min={1}
              max={10}
              start={6}
              clearable
            />
          )}
        </Question>
      </Section>
      <Section title="Circadian health">
        <Question label="See direct sunlight upon waking up?">
          {(id) => (
            <YesNo
              labelId={id}
              value={journal.sunlight}
              onChange={(sunlight) =>
                set({
                  sunlight,
                  sunlightMinutes: journal.sunlightMinutes ?? 10,
                  sunlightAt: journal.sunlightAt ?? '07:00',
                })
              }
            />
          )}
        </Question>
        {journal.sunlight && (
          <>
            <Question label="For how long (minutes)?" follow>
              {(id) => (
                <Stepper
                  labelId={id}
                  value={journal.sunlightMinutes}
                  onChange={(sunlightMinutes) => set({ sunlightMinutes })}
                  min={1}
                  max={240}
                  step={5}
                  start={10}
                  unit=" min"
                  clearable
                />
              )}
            </Question>
            <TimeSlider
              label="When did this occur?"
              value={journal.sunlightAt ?? '07:00'}
              presets={SUNLIGHT_PRESETS}
              onChange={(sunlightAt) => set({ sunlightAt })}
            />
          </>
        )}
      </Section>
      <Section title="Lifestyle">
        <Question label="Experience any stress?">
          {(id) => (
            <YesNo labelId={id} value={journal.stress} onChange={(stress) => set({ stress })} />
          )}
        </Question>
        <Question label="Have any alcoholic drinks?">
          {(id) => (
            <YesNo
              labelId={id}
              value={journal.alcohol}
              onChange={(alcohol) => set({ alcohol, alcoholDrinks: journal.alcoholDrinks ?? 1 })}
            />
          )}
        </Question>
        {journal.alcohol && (
          <Question label="How many drinks?" follow>
            {(id) => (
              <Stepper
                labelId={id}
                value={journal.alcoholDrinks}
                onChange={(alcoholDrinks) => set({ alcoholDrinks })}
                min={1}
                max={20}
                start={1}
                clearable
              />
            )}
          </Question>
        )}
        <Question label="Have any caffeine?">
          {(id) => (
            <YesNo
              labelId={id}
              value={journal.caffeine}
              onChange={(caffeine) =>
                set({
                  caffeine,
                  caffeineServings: journal.caffeineServings ?? 1,
                  caffeineLastAt: journal.caffeineLastAt ?? '14:00',
                })
              }
            />
          )}
        </Question>
        {journal.caffeine && (
          <>
            <Question label="How many servings?" follow>
              {(id) => (
                <Stepper
                  labelId={id}
                  value={journal.caffeineServings}
                  onChange={(caffeineServings) => set({ caffeineServings })}
                  min={1}
                  max={20}
                  start={1}
                  clearable
                />
              )}
            </Question>
            <TimeSlider
              label="When was your last serving?"
              value={journal.caffeineLastAt ?? '14:00'}
              presets={CAFFEINE_PRESETS}
              onChange={(caffeineLastAt) => set({ caffeineLastAt })}
              note={
                isLateCaffeineTime(journal.caffeineLastAt ?? '14:00')
                  ? 'After 15:00 — noted in your trends because late caffeine can affect sleep.'
                  : null
              }
            />
          </>
        )}
        <Question label="Hydrated sufficiently?">
          {(id) => (
            <YesNo
              labelId={id}
              value={journal.hydrated}
              onChange={(hydrated) => set({ hydrated })}
            />
          )}
        </Question>
      </Section>
      <Section title="Notes">
        <label className={styles.field}>
          Bodyweight (kg, optional)
          <input
            type="number"
            inputMode="decimal"
            min={20}
            max={500}
            step={0.1}
            placeholder="e.g. 72.5"
            value={bodyweightKg}
            onChange={(event) => setBodyweightKg(event.target.value)}
          />
        </label>
        <div className={styles.field}>
          <div className={styles.noteHead}>
            <label htmlFor="check-in-note">Anything your coach should know?</label>
            <span className={styles.counter} aria-live="polite">
              {note.length}/{NOTE_MAX_LENGTH}
            </span>
          </div>
          <textarea
            id="check-in-note"
            maxLength={NOTE_MAX_LENGTH}
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className={styles.promptChips} role="group" aria-label="Quick note tags">
            {NOTE_PROMPTS.map((phrase) => {
              const active = note
                .split(/[,\n]/)
                .map((part) => part.trim().toLowerCase())
                .includes(phrase.toLowerCase());
              return (
                <button
                  key={phrase}
                  type="button"
                  className={active ? styles.chipActive : styles.chip}
                  aria-pressed={active}
                  onClick={() => setNote((current) => toggleNotePhrase(current, phrase))}
                >
                  {phrase}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      {!!previewAlerts.length && (
        <div className={styles.alertPreview}>
          <AlertTriangle size={15} aria-hidden />
          <div>
            <strong>Coach highlight preview</strong>
            <p>{previewAlerts.map((alert) => alert.label).join(' · ')}</p>
          </div>
        </div>
      )}

      <button type="submit" className="button dark" disabled={busy}>
        Share check-in with my coach
      </button>
    </form>
  );
}
