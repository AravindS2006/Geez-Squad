'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  ClipboardPen,
  Dumbbell,
  MessageCircle,
  Pencil,
  Plus,
  ScanLine,
  Smartphone,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import type { ClassView, ClientView, Plan, WorkspaceData } from '@/lib/types';
import {
  buildCoachDailyView,
  buildMemberDailyView,
  summarizeTodayNutrition,
  type CoachRosterRow,
  type TodayNutritionSummary,
  type TrackedMetric,
} from '@/lib/daily-workspace';
import { fetchJson } from '@/lib/client';
import { exerciseName } from '@/lib/catalog';
import type { NutritionData } from '@/lib/nutrition';
import { Avatar, EmptyState, TextAction } from './ui';
import { useTimeFormat } from './time-provider';
import s from './daily-dashboard.module.css';

type RosterFilter = 'all' | 'follow-ups' | 'no-plan' | 'checked-in';

function TrackedMetricsStrip({ metrics, label }: { metrics: TrackedMetric[]; label: string }) {
  return (
    <section className={s.metricsStrip} aria-label={label}>
      {metrics.map((metric) => (
        <div
          key={metric.id}
          className={s.metricCell}
          data-unknown={metric.unknown ? 'true' : undefined}
        >
          <span className={s.metricLabel}>
            {metric.tone && metric.tone !== 'default' && (
              <span className={s.metricDot} data-tone={metric.tone} aria-hidden="true" />
            )}
            {metric.label}
          </span>
          <strong className={s.metricValue}>
            {metric.unknown && <span className={s.srOnly}>Unknown: </span>}
            {metric.value}
          </strong>
          <small className={s.metricDetail}>{metric.detail}</small>
        </div>
      ))}
    </section>
  );
}

function participantSummary(session: ClassView, coach: boolean) {
  const count = session.participantCount ?? session.participants.length;
  if (count === 1)
    return coach
      ? `1-on-1 with ${session.participants[0]?.name ?? 'your trainee'}`
      : '1-on-1 with your coach';
  return `${count} ${coach ? 'enrolled' : 'enrolled including you'}`;
}

function canManage(session: ClassView) {
  return session.permissions?.canManage !== false;
}

export function CoachDailyHome({
  data,
  base,
  onSchedule,
  onEditSession,
  onOpenClass,
  onClient,
  onProgress,
  onNavigate,
  onReviewFollowUps,
}: {
  data: WorkspaceData;
  base: string;
  onSchedule: () => void;
  onEditSession: (session: ClassView) => void;
  onOpenClass: (session: ClassView) => void;
  onClient: (person: ClientView) => void;
  onProgress: (person: ClientView) => void;
  onNavigate: (view: string) => void;
  onReviewFollowUps: () => void;
}) {
  const { dateLabel, timeLabel, timeZone, studioTimeLabel } = useTimeFormat();
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');
  const view = useMemo(() => buildCoachDailyView(data, timeZone), [data, timeZone]);
  const next = view.nextSession;
  const nextLive = next?.status === 'live';

  const counts = useMemo(
    () => ({
      all: view.roster.length,
      'follow-ups': view.followUps.length,
      'no-plan': view.roster.filter((row) => !row.plan).length,
      'checked-in': view.roster.filter((row) => row.checkedInToday).length,
    }),
    [view.followUps.length, view.roster],
  );

  const visibleRoster = useMemo(() => {
    const filtered = view.roster.filter((row) => {
      if (rosterFilter === 'follow-ups') return row.needsFollowUp;
      if (rosterFilter === 'no-plan') return !row.plan;
      if (rosterFilter === 'checked-in') return row.checkedInToday;
      return true;
    });
    return filtered.slice(0, 8);
  }, [rosterFilter, view.roster]);

  const scheduleRows = [...view.todaySessions, ...view.upcomingLater];

  function renderSessionRow(session: ClassView) {
    const planName = session.planId ? view.sessionPlanNames.get(session.planId) : undefined;
    const hasPlan = Boolean(planName || (session.workout && session.workout.length > 0));
    const count = session.participantCount ?? session.participants.length;
    const zoneNote = studioTimeLabel(session.startsAt);
    return (
      <li key={session.id} className={s.scheduleRow}>
        <div className={s.scheduleTime}>
          <strong>{timeLabel(session.startsAt)}</strong>
          <span>
            {session.status === 'live'
              ? 'Live now'
              : `${dateLabel(session.startsAt)}${zoneNote ? ` · IST ${zoneNote}` : ''}`}
          </span>
        </div>
        <div className={s.scheduleBody}>
          <div className={s.scheduleTitleLine}>
            <strong>{session.title}</strong>
            <span className={`${s.tag} ${session.status === 'live' ? s.tagLime : ''}`}>
              {session.status}
            </span>
          </div>
          <div className={s.scheduleMeta}>
            <span>
              {session.duration} min · {participantSummary(session, true)}
            </span>
            {hasPlan ? (
              <span className={s.tag}>{planName ?? 'Plan snapshot'}</span>
            ) : (
              <span className={`${s.tag} ${s.tagWarning}`}>No plan</span>
            )}
            {session.status === 'scheduled' && count === 0 && (
              <span className={`${s.tag} ${s.tagWarning}`}>No trainees</span>
            )}
          </div>
        </div>
        <div className={s.scheduleActions}>
          {session.status === 'scheduled' && canManage(session) && (
            <button
              type="button"
              className="button outline small-button"
              onClick={() => onEditSession(session)}
              aria-label={`Edit ${session.title}`}
            >
              <Pencil size={14} aria-hidden="true" />
              Edit
            </button>
          )}
          <button
            type="button"
            className={`button small-button ${session.status === 'live' ? 'lime' : 'outline'}`}
            onClick={() => onOpenClass(session)}
          >
            Open studio
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
      </li>
    );
  }

  function renderRosterRow(row: CoachRosterRow, index: number) {
    return (
      <li key={row.person.id} className={s.rosterRow}>
        <button type="button" className={s.rosterIdentity} onClick={() => onClient(row.person)}>
          <Avatar name={row.person.name} index={index} small />
          <span>
            <span className={s.rosterNameLine}>
              <strong>{row.person.name}</strong>
              {row.hasCoachNote && <span className={`${s.tag} ${s.tagMuted}`}>Note</span>}
            </span>
            <span className={s.rosterGoal}>{row.person.goal}</span>
          </span>
        </button>
        <div className={s.rosterFacts}>
          <div className={s.rosterFactLine}>
            {row.plan ? (
              <span className={s.tag}>{row.plan.name}</span>
            ) : (
              <span className={`${s.tag} ${s.tagWarning}`}>No plan</span>
            )}
            {row.hasAlert ? (
              <span className={`${s.tag} ${s.tagDanger}`}>
                <AlertTriangle size={11} aria-hidden="true" />
                {row.alerts[0].label}
              </span>
            ) : row.checkedInToday && row.checkIn ? (
              <span>
                Energy {row.checkIn.energy}/5 · Soreness {row.checkIn.soreness}/5
                {row.journalLine ? ` · ${row.journalLine}` : ''}
              </span>
            ) : row.journalLine ? (
              <span>{row.journalLine}</span>
            ) : null}
          </div>
          <div className={s.rosterFactLine}>
            {row.checkIn ? (
              <span>
                {row.checkedInToday
                  ? `Checked in today${row.checkIn.sleepHours !== null ? ` · ${row.checkIn.sleepHours}h sleep` : ''}`
                  : `Last check-in ${dateLabel(row.checkIn.createdAt)}`}
              </span>
            ) : (
              <span className={s.rosterUnknown}>Check-in: not yet</span>
            )}
            <span>·</span>
            {row.completedSetsThisWeek !== null ? (
              <span>{row.completedSetsThisWeek} sets in 7d</span>
            ) : (
              <span className={s.rosterUnknown}>No saved sets</span>
            )}
          </div>
        </div>
        <div className={s.rowActions}>
          {!data.demo && (
            <Link
              href={`${base}?view=follow-ups&trainee=${encodeURIComponent(row.person.id)}`}
              className={s.iconAction}
              aria-label={`Follow up with ${row.person.name}`}
              title="Follow-ups & notes"
            >
              <ClipboardCheck size={15} aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            className={s.iconAction}
            onClick={() => onProgress(row.person)}
            aria-label={`Progress for ${row.person.name}`}
            title="Training progress"
          >
            <Activity size={15} aria-hidden="true" />
          </button>
          <Link
            href={`${base}?view=weekly&trainee=${encodeURIComponent(row.person.id)}`}
            className={s.iconAction}
            aria-label={`Weekly report for ${row.person.name}`}
            title="Weekly report"
          >
            <TrendingUp size={15} aria-hidden="true" />
          </Link>
          <Link
            href={`${base}?view=messages&with=${encodeURIComponent(row.person.id)}`}
            className={s.iconAction}
            aria-label={`Message ${row.person.name}`}
            title="Message"
          >
            <MessageCircle size={15} aria-hidden="true" />
          </Link>
        </div>
      </li>
    );
  }

  return (
    <div className={s.stack}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">COACHING</span>
          <h1>Coaching overview</h1>
          <p>Today’s roster, upcoming sessions, preparation gaps, and follow-ups.</p>
        </div>
        <button type="button" className="button dark" onClick={onSchedule}>
          <Plus size={17} aria-hidden="true" /> Schedule session
        </button>
      </div>

      <section className={s.hero} aria-label="Next coaching action">
        <div className={s.heroMain}>
          <span className={s.heroKicker}>
            <span className={s.heroDot} aria-hidden="true" />
            {nextLive
              ? 'LIVE NOW'
              : view.todaySessions.length > 0
                ? 'NEXT TODAY'
                : 'NEXT IN YOUR STUDIO'}
          </span>
          <h2 className={s.heroTitle}>{next?.title || 'Good movement starts with connection.'}</h2>
          <p className={s.heroMeta}>
            {next
              ? `${dateLabel(next.startsAt)} · ${timeLabel(next.startsAt)}${studioTimeLabel(next.startsAt) ? ` (studio ${studioTimeLabel(next.startsAt)})` : ''} · ${next.duration} min`
              : 'Schedule a 1-on-1 session and move each trainee forward.'}
          </p>
          {next && next.participants.length > 0 && (
            <div className={s.heroParticipants}>
              <div className={s.avatarStack}>
                {next.participants.slice(0, 4).map((person, index) => (
                  <Avatar key={person.id} name={person.name} index={index} small />
                ))}
              </div>
              <span>{participantSummary(next, true)}</span>
            </div>
          )}
          {view.nextSessionPrepGaps.length > 0 && (
            <div className={s.heroChips} aria-label="Session preparation gaps">
              {view.nextSessionPrepGaps.map((gap) => (
                <span key={gap.id} className={s.heroChip}>
                  <AlertTriangle size={12} aria-hidden="true" />
                  {gap.label}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className={s.heroActions}>
          <button
            type="button"
            className={s.heroPrimary}
            onClick={() => (next ? onOpenClass(next) : onSchedule())}
          >
            {next ? 'Open studio' : 'Create your first session'}
            <ArrowUpRight size={17} aria-hidden="true" />
          </button>
          {next &&
            next.status === 'scheduled' &&
            canManage(next) &&
            view.nextSessionPrepGaps.length > 0 && (
              <button type="button" className={s.heroSecondary} onClick={() => onEditSession(next)}>
                <Pencil size={14} aria-hidden="true" />
                Prep session
              </button>
            )}
        </div>
      </section>

      <TrackedMetricsStrip metrics={view.metrics} label="Today’s coaching metrics" />

      <div className={s.coachGrid}>
        <div className={s.column}>
          <section className={s.card} aria-labelledby="coach-today-schedule">
            <div className={s.cardHead}>
              <div>
                <h2 id="coach-today-schedule">Today’s schedule</h2>
                <p>
                  {view.todaySessions.length
                    ? `${view.todaySessions.length} ${view.todaySessions.length === 1 ? 'session' : 'sessions'} today · ${timeZone}`
                    : view.upcomingLater.length
                      ? `No sessions today · Showing upcoming · ${timeZone}`
                      : `No sessions scheduled today · ${timeZone}`}
                </p>
              </div>
              <div className={s.cardLinks}>
                {!data.demo && (
                  <Link href={`${base}?view=calendar`} className={s.inlineLink}>
                    <CalendarDays size={13} aria-hidden="true" />
                    IST calendar
                  </Link>
                )}
                <TextAction onClick={() => onNavigate('sessions')}>Live sessions</TextAction>
              </div>
            </div>
            {scheduleRows.length ? (
              <>
                <ul className={s.scheduleList}>
                  {(view.todaySessions.length ? view.todaySessions : view.upcomingLater).map(
                    renderSessionRow,
                  )}
                </ul>
                {view.todaySessions.length > 0 && view.upcomingLater.length > 0 && (
                  <>
                    <h3 className={s.subLabel}>Later this week</h3>
                    <ul className={s.scheduleList}>{view.upcomingLater.map(renderSessionRow)}</ul>
                  </>
                )}
              </>
            ) : (
              <EmptyState
                title="No upcoming sessions"
                text="Schedule a 1-on-1 or small squad session to prepare your week."
                action={
                  <button type="button" className="button lime" onClick={onSchedule}>
                    Schedule session
                  </button>
                }
              />
            )}
          </section>

          <section className={s.card} aria-labelledby="coach-today-roster">
            <div className={s.cardHead}>
              <div>
                <h2 id="coach-today-roster">Today’s roster</h2>
                <p>Plans, self-reported check-ins, saved sets, notes, and direct links.</p>
              </div>
              <div className={s.cardLinks}>
                <Link href={`${base}?view=floor`} className={s.inlineLink}>
                  <ClipboardPen size={13} aria-hidden="true" />
                  Logbook
                </Link>
                <TextAction onClick={() => onNavigate('clients')}>View all</TextAction>
              </div>
            </div>
            {view.hasClients ? (
              <>
                <div className={s.filterBar} role="group" aria-label="Filter roster">
                  {(
                    [
                      ['all', 'All'],
                      ['follow-ups', 'Follow-ups'],
                      ['no-plan', 'No plan'],
                      ['checked-in', 'Checked in'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={s.filterChip}
                      aria-pressed={rosterFilter === id}
                      onClick={() => setRosterFilter(id)}
                    >
                      {label}
                      <span className={s.filterCount}>{counts[id]}</span>
                    </button>
                  ))}
                </div>
                {visibleRoster.length ? (
                  <ul className={s.rosterList}>{visibleRoster.map(renderRosterRow)}</ul>
                ) : (
                  <p className={s.quietNote}>No trainees match this filter right now.</p>
                )}
                {counts[rosterFilter] > visibleRoster.length && (
                  <p className={s.quietNote}>
                    Showing {visibleRoster.length} of {counts[rosterFilter]} trainees.{' '}
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => onNavigate('clients')}
                    >
                      Open full roster
                    </button>
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                title="Build your circle."
                text={
                  data.permissions?.admin || data.demo
                    ? 'Add your first member and assign their membership.'
                    : 'An admin can assign trainees to you from Team. You can still prepare plans and host the sessions you are given.'
                }
                action={
                  data.permissions?.admin || data.demo ? (
                    <button
                      type="button"
                      className="button lime"
                      onClick={() => onNavigate('members')}
                    >
                      Add a member
                    </button>
                  ) : undefined
                }
              />
            )}
          </section>
        </div>

        <aside className={s.card} aria-labelledby="coach-prep-followups">
          <div className={s.cardHead}>
            <div>
              <h2 id="coach-prep-followups">Prep & follow-ups</h2>
              <p>Review the person before adjusting their workout.</p>
            </div>
            <TextAction onClick={onReviewFollowUps}>Review all</TextAction>
          </div>

          <div className={s.sectionBlock}>
            <div className={s.sectionBlockHead}>
              <h3>Preparation gaps</h3>
              <Link href={`${base}?view=plans`} className={s.inlineLink}>
                Plans
                <ArrowUpRight size={12} aria-hidden="true" />
              </Link>
            </div>
            {view.prepItems.length ? (
              <ul className={s.actionList}>
                {view.prepItems.slice(0, 5).map((item) => (
                  <li key={item.id} className={s.actionItem}>
                    <div className={s.actionItemBody}>
                      <strong>{item.title}</strong>
                      <small>{item.detail}</small>
                    </div>
                    {item.session && item.canManage ? (
                      <button
                        type="button"
                        className={s.actionItemBtn}
                        onClick={() => onEditSession(item.session!)}
                      >
                        {item.actionLabel}
                      </button>
                    ) : item.person ? (
                      <button
                        type="button"
                        className={s.actionItemBtn}
                        onClick={() => onClient(item.person!)}
                      >
                        {item.actionLabel}
                      </button>
                    ) : (
                      <span className={`${s.tag} ${s.tagMuted}`}>Host manages</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={s.quietNote}>
                {view.hasClients || scheduleRows.length
                  ? 'No preparation gaps found for current sessions or roster.'
                  : 'Preparation cues will appear when sessions or trainees are added.'}
              </p>
            )}
            {view.prepItems.length > 5 && (
              <p className={s.quietNote}>
                {view.prepItems.length - 5} more preparation gaps in your sessions and roster.
              </p>
            )}
          </div>

          <div className={s.sectionBlock}>
            <div className={s.sectionBlockHead}>
              <h3>Follow-ups</h3>
              <Link href={`${base}?view=check-ins`} className={s.inlineLink}>
                Check-ins
                <ArrowUpRight size={12} aria-hidden="true" />
              </Link>
            </div>
            {view.followUps.length ? (
              <div>
                {view.followUps.slice(0, 5).map((row, index) => (
                  <div key={row.person.id} className={s.followUpRow}>
                    <button
                      type="button"
                      className={s.followUpTrigger}
                      data-alert={row.hasAlert ? 'true' : undefined}
                      onClick={() => onClient(row.person)}
                    >
                      <Avatar name={row.person.name} index={index} small />
                      <span>
                        <strong>{row.person.name}</strong>
                        <small>{row.followUpReasons.join(' · ')}</small>
                      </span>
                    </button>
                    <Link
                      href={`${base}?view=messages&with=${encodeURIComponent(row.person.id)}`}
                      className={s.iconAction}
                      aria-label={`Message ${row.person.name}`}
                      title="Message"
                    >
                      <MessageCircle size={15} aria-hidden="true" />
                    </Link>
                  </div>
                ))}
                {view.followUps.length > 5 && (
                  <p className={s.quietNote}>
                    {view.followUps.length - 5} more follow-ups are available in Coaching clients.
                  </p>
                )}
              </div>
            ) : (
              <p className={s.quietNote}>
                {view.hasClients
                  ? 'No current follow-ups from shared check-ins, plans, or saved activity.'
                  : 'Follow-ups appear once trainees are assigned to you.'}
              </p>
            )}
            <p className={s.quietNote}>
              Check-ins are self-reported. Missing logs stay unknown and do not mark missed
              sessions.
            </p>
          </div>

          <div className={s.sectionBlock}>
            <div className={s.sectionBlockHead}>
              <h3>Jump to</h3>
            </div>
            <div className={s.quickRail}>
              {!data.demo && (
                <>
                  <Link href={`${base}?view=calendar`} className={s.quickPill}>
                    <CalendarDays size={14} aria-hidden="true" />
                    Calendar
                  </Link>
                  <Link href={`${base}?view=follow-ups`} className={s.quickPill}>
                    <ClipboardCheck size={14} aria-hidden="true" />
                    Notes & follow-ups
                  </Link>
                </>
              )}
              <Link href={`${base}?view=floor`} className={s.quickPill}>
                <ClipboardPen size={14} aria-hidden="true" />
                Logbook
              </Link>
              <Link href={`${base}?view=check-ins`} className={s.quickPill}>
                <ClipboardCheck size={14} aria-hidden="true" />
                Check-ins
              </Link>
              <Link href={`${base}?view=reports`} className={s.quickPill}>
                <ClipboardList size={14} aria-hidden="true" />
                Reports
              </Link>
              <Link href={`${base}?view=messages`} className={s.quickPill}>
                <MessageCircle size={14} aria-hidden="true" />
                Messages
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function MemberDailyHome({
  data,
  base,
  onOpenClass,
  onCheckIn,
  onOpenPlan,
  onNavigate,
}: {
  data: WorkspaceData;
  base: string;
  onOpenClass: (session: ClassView) => void;
  onCheckIn: () => void;
  onOpenPlan: (plan: Plan) => void;
  onNavigate: (view: string) => void;
}) {
  const { dateLabel, timeLabel, timeZone, studioTimeLabel } = useTimeFormat();
  const view = useMemo(() => buildMemberDailyView(data, timeZone), [data, timeZone]);
  const [nutritionState, setNutritionState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error';
    summary: TodayNutritionSummary | null;
    retryKey: number;
  }>(() => ({
    status: data.demo || data.user.role === 'unset' ? 'idle' : 'loading',
    summary: null,
    retryKey: 0,
  }));

  const skipNutrition = data.demo || data.user.role === 'unset';
  useEffect(() => {
    if (skipNutrition) return;
    let active = true;
    const controller = new AbortController();
    const today = view.studioDayKey;
    fetchJson<NutritionData>(`/api/nutrition?date=${today}`, { signal: controller.signal })
      .then((res) => {
        if (!active) return;
        setNutritionState((prev) => ({
          ...prev,
          status: 'ready',
          summary: summarizeTodayNutrition(res.entries, res.profile, today),
        }));
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setNutritionState((prev) => ({ ...prev, status: 'error', summary: null }));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [skipNutrition, view.studioDayKey, nutritionState.retryKey]);

  const action = view.nextAction;
  const plan = view.assignedPlan;
  const checkIn = view.latestCheckIn;
  const nutrition = nutritionState.summary;

  function triggerHeroAction() {
    if (action.session) onOpenClass(action.session);
    else if (action.kind === 'assigned-plan') onNavigate('practice');
    else if (action.kind === 'check-in') onCheckIn();
    else onNavigate('practice');
  }

  return (
    <div className={s.stack}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR TRAINING</span>
          <h1>Welcome back, {data.user.name.split(' ')[0]}</h1>
          <p>Your next session, training, check-in, nutrition, and progress.</p>
        </div>
        <button type="button" className="button dark" onClick={() => onNavigate('practice')}>
          <ScanLine size={17} aria-hidden="true" /> Practice
        </button>
      </div>

      <section className={s.hero} aria-label="Next action">
        <div className={s.heroMain}>
          <span className={s.heroKicker}>
            <span className={s.heroDot} aria-hidden="true" />
            {action.kicker}
          </span>
          <h2 className={s.heroTitle}>{action.title}</h2>
          <p className={s.heroMeta}>
            {action.session
              ? `${dateLabel(action.session.startsAt)} · ${timeLabel(action.session.startsAt)}${studioTimeLabel(action.session.startsAt) ? ` (studio ${studioTimeLabel(action.session.startsAt)})` : ''} · ${action.session.duration} min`
              : action.kind === 'assigned-plan' && plan
                ? `${plan.blocks.length} ${plan.blocks.length === 1 ? 'movement' : 'movements'} ready to train at your pace.`
                : action.kind === 'check-in'
                  ? 'Skipped questions stay unknown. Takes less than a minute.'
                  : 'Your coach’s sessions will appear here. Practice locally while you wait.'}
          </p>
          {action.session && (
            <div className={s.heroParticipants}>
              {action.session.participants.length > 0 && (
                <div className={s.avatarStack}>
                  {action.session.participants.slice(0, 4).map((person, index) => (
                    <Avatar key={person.id} name={person.name} index={index} small />
                  ))}
                </div>
              )}
              <span>{participantSummary(action.session, false)}</span>
            </div>
          )}
        </div>
        <div className={s.heroActions}>
          <button type="button" className={s.heroPrimary} onClick={triggerHeroAction}>
            {action.ctaLabel}
            <ArrowUpRight size={17} aria-hidden="true" />
          </button>
        </div>
      </section>

      <TrackedMetricsStrip metrics={view.metrics} label="Your tracked metrics" />

      <div className={s.essentialsGrid}>
        <section className={s.essentialCard} aria-labelledby="member-training-title">
          <div className={s.essentialHead}>
            <h2 id="member-training-title" className={s.essentialTitle}>
              <Dumbbell size={17} aria-hidden="true" />
              Training
            </h2>
            <Link href={`${base}?view=plans`} className={s.inlineLink}>
              Plans
              <ArrowUpRight size={12} aria-hidden="true" />
            </Link>
          </div>
          <div className={s.essentialBody}>
            {plan ? (
              <>
                <p className={s.essentialCopy}>Your coach assigned {plan.name}.</p>
                <p className={s.quietNote}>
                  {plan.blocks.length} {plan.blocks.length === 1 ? 'movement' : 'movements'} ·{' '}
                  {plan.blocks.reduce((sum, block) => sum + block.sets, 0)} sets total
                </p>
                <div className={s.chipRow}>
                  {plan.blocks.slice(0, 3).map((block, index) => (
                    <span key={block.id ?? `${block.exercise}-${index}`} className={s.tag}>
                      {exerciseName(block.exercise)}
                    </span>
                  ))}
                  {plan.blocks.length > 3 && (
                    <span className={`${s.tag} ${s.tagMuted}`}>+{plan.blocks.length - 3}</span>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className={s.essentialHeadline}>No workout plan assigned yet</p>
                <p className={s.essentialCopy}>
                  Your coach can assign a plan. Meanwhile, browse movements or log a solo practice.
                </p>
              </>
            )}
          </div>
          <div className={s.essentialFooter}>
            {plan ? (
              action.kind === 'assigned-plan' ? (
                <button
                  type="button"
                  className="button outline small-button"
                  onClick={() => onOpenPlan(plan)}
                >
                  View plan
                </button>
              ) : (
                <button
                  type="button"
                  className="button dark small-button"
                  onClick={() => onNavigate('practice')}
                >
                  Train assigned plan
                </button>
              )
            ) : (
              <button
                type="button"
                className="button outline small-button"
                onClick={() => onNavigate('plans')}
              >
                Explore movements
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </section>

        <section className={s.essentialCard} aria-labelledby="member-checkin-title">
          <div className={s.essentialHead}>
            <h2 id="member-checkin-title" className={s.essentialTitle}>
              <ClipboardCheck size={17} aria-hidden="true" />
              Check-in
            </h2>
            <span className={`${s.tag} ${view.checkedInToday ? s.tagLime : s.tagMuted}`}>
              {view.checkedInToday ? 'Today' : checkIn ? dateLabel(checkIn.createdAt) : 'Pending'}
            </span>
          </div>
          <div className={s.essentialBody}>
            {checkIn ? (
              <>
                <dl className={s.kvList}>
                  <div className={s.kvItem}>
                    <dt>Energy</dt>
                    <dd>{checkIn.energy}/5</dd>
                  </div>
                  <div className={s.kvItem}>
                    <dt>Soreness</dt>
                    <dd>{checkIn.soreness}/5</dd>
                  </div>
                  <div
                    className={s.kvItem}
                    data-unknown={checkIn.sleepHours === null ? 'true' : undefined}
                  >
                    <dt>Sleep</dt>
                    <dd>
                      {checkIn.sleepHours === null ? (
                        <>
                          <span className={s.srOnly}>Unknown</span>—
                        </>
                      ) : (
                        `${checkIn.sleepHours}h`
                      )}
                    </dd>
                  </div>
                </dl>
                {view.checkInJournalLine ? (
                  <p className={s.quietNote}>{view.checkInJournalLine}</p>
                ) : (
                  <p className={s.quietNote}>Optional daily habits skipped stay unknown.</p>
                )}
              </>
            ) : (
              <>
                <p className={s.essentialHeadline}>{data.user.goal}</p>
                <p className={s.essentialCopy}>
                  Share your energy and soreness before your next workout.
                </p>
              </>
            )}
          </div>
          <div className={s.essentialFooter}>
            <button type="button" className="button outline small-button" onClick={onCheckIn}>
              Update my check-in
            </button>
          </div>
        </section>

        <section className={s.essentialCard} aria-labelledby="member-nutrition-title">
          <div className={s.essentialHead}>
            <h2 id="member-nutrition-title" className={s.essentialTitle}>
              <Utensils size={17} aria-hidden="true" />
              Nutrition
            </h2>
            {nutrition && (
              <span className={`${s.tag} ${nutrition.shareWithCoach ? '' : s.tagMuted}`}>
                {nutrition.shareWithCoach ? 'Shared' : 'Private'}
              </span>
            )}
          </div>
          <div className={s.essentialBody}>
            {skipNutrition ? (
              <>
                <p className={s.essentialCopy}>
                  {data.demo
                    ? 'Sample mode keeps nutrition local. Open Nutrition to try logging meals and water.'
                    : 'Finish profile setup to start your private nutrition journal.'}
                </p>
              </>
            ) : nutritionState.status === 'loading' ? (
              <p className={s.quietNote} role="status">
                Loading today’s journal…
              </p>
            ) : nutritionState.status === 'error' ? (
              <p className={s.quietNote}>
                Today’s journal is unavailable right now.{' '}
                <button
                  type="button"
                  className="text-link"
                  onClick={() =>
                    setNutritionState((prev) => ({
                      status: 'loading',
                      summary: null,
                      retryKey: prev.retryKey + 1,
                    }))
                  }
                >
                  Retry
                </button>
              </p>
            ) : nutrition ? (
              <>
                <dl className={s.kvList}>
                  <div
                    className={s.kvItem}
                    data-unknown={nutrition.calories.value === null ? 'true' : undefined}
                  >
                    <dt>kcal</dt>
                    <dd>
                      {nutrition.calories.value === null ? (
                        <>
                          <span className={s.srOnly}>Energy not entered</span>—
                        </>
                      ) : (
                        nutrition.calories.value
                      )}
                    </dd>
                  </div>
                  <div
                    className={s.kvItem}
                    data-unknown={nutrition.protein.value === null ? 'true' : undefined}
                  >
                    <dt>Protein (g)</dt>
                    <dd>
                      {nutrition.protein.value === null ? (
                        <>
                          <span className={s.srOnly}>Protein not entered</span>—
                        </>
                      ) : (
                        nutrition.protein.value
                      )}
                    </dd>
                  </div>
                  <div
                    className={s.kvItem}
                    data-unknown={nutrition.waterMl.value === null ? 'true' : undefined}
                  >
                    <dt>Water (ml)</dt>
                    <dd>
                      {nutrition.waterMl.value === null ? (
                        <>
                          <span className={s.srOnly}>Water not logged</span>—
                        </>
                      ) : (
                        nutrition.waterMl.value
                      )}
                    </dd>
                  </div>
                </dl>
                <p className={s.quietNote}>
                  {nutrition.entryCount === 0
                    ? 'Nothing logged yet today. Unentered values stay unknown.'
                    : `${nutrition.entryCount} ${nutrition.entryCount === 1 ? 'entry' : 'entries'} today${nutrition.byCoachCount ? ` · ${nutrition.byCoachCount} by coach` : ''}${nutrition.calories.target !== null ? ` · Target ${nutrition.calories.target} kcal` : ''}`}
                </p>
              </>
            ) : null}
          </div>
          <div className={s.essentialFooter}>
            <Link href={`${base}?view=nutrition`} className="button outline small-button">
              Log food
            </Link>
            <Link href={`${base}?view=weekly`} className={s.inlineLink}>
              <CalendarDays size={13} aria-hidden="true" />
              Weekly report
            </Link>
          </div>
        </section>
      </div>

      {view.upcomingSessions.length > 1 && (
        <section className={s.upcomingBar} aria-labelledby="member-upcoming-more">
          <div className={s.upcomingBarHead}>
            <h2 id="member-upcoming-more">Coming up next</h2>
            <Link href={`${base}?view=sessions`} className={s.inlineLink}>
              All sessions
              <ArrowUpRight size={12} aria-hidden="true" />
            </Link>
          </div>
          <ul className={s.upcomingBarList}>
            {view.upcomingSessions.slice(1, 3).map((session) => (
              <li key={session.id} className={s.upcomingBarRow}>
                <div className={s.upcomingBarInfo}>
                  <strong>{session.title}</strong>
                  <span>
                    {dateLabel(session.startsAt)} · {timeLabel(session.startsAt)} ·{' '}
                    {session.duration} min
                  </span>
                </div>
                <button
                  type="button"
                  className="button outline small-button"
                  onClick={() => onOpenClass(session)}
                >
                  Open studio
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <aside className={s.companionBar} aria-label="Android Health Connect companion">
        <div className={s.companionCopy}>
          <span className={s.companionIcon} aria-hidden="true">
            <Smartphone size={17} />
          </span>
          <div>
            <strong>Android companion</strong>
            <span>
              {data.demo
                ? 'Offline Health Connect export for steps, sleep, and active kcal. Sign in to import your own JSON.'
                : 'Offline Health Connect export for steps, sleep, and active kcal. Import JSON below in Phone activity.'}
            </span>
          </div>
        </div>
        <Link href="/companion" prefetch={false} className="button outline small-button">
          Open companion
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </aside>
    </div>
  );
}
