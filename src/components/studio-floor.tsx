'use client';
/**
 * Studio floor: the coach's companion for in-person coaching at the studio. Today's
 * front-desk check-in code (with a full-screen view for the reception tablet), who is in the
 * studio today, and for each member a quick floor-session logger, the six-test Geez mobility
 * screen and their history calendar.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ClipboardPen,
  Gauge,
  Maximize2,
  Minus,
  Plus,
  Search,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { fetchJson } from '@/lib/client';
import { exercises as library } from '@/lib/catalog';
import {
  FLOOR_FOCUS,
  MOBILITY_TESTS,
  calendarDays,
  floorTotals,
  mobilityBand,
  mobilityFocus,
  mobilityScore,
  studioDay,
  type FloorExercise,
  type MobilityScores,
} from '@/lib/studio-floor';
import type { WorkspaceData } from '@/lib/types';
import { GeezLogo } from './geez-logo';
import { ActivityCalendar } from './activity-calendar';
import { useToast } from './primitives/toast';
import { Avatar, EmptyState, Modal, PageHeading } from './ui';
import s from './studio-floor.module.css';

type RosterMember = {
  id: string;
  name: string;
  goal: string;
  hasAccount: boolean;
  mobility: { total: number; assessedOn: string } | null;
  lastSession: { date: string; focus: string } | null;
  checkedInAt: string | null;
};
type Roster = { today: string; checkInCode: string | null; members: RosterMember[] };
type MemberDetail = {
  member: { id: string; name: string; goal: string };
  assessments: {
    id: string;
    assessedOn: string;
    total: number;
    note: string;
    scores: MobilityScores | null;
  }[];
  sessions: {
    id: string;
    date: string;
    focus: string;
    exercises: FloorExercise[];
    energy: number | null;
    note: string;
  }[];
  attendance: string[];
};

const ENERGY = ['😮‍💨', '😐', '🙂', '💪', '🔥'];
const sessionId = () => `floor-${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;

function demoRoster(workspace: WorkspaceData): Roster {
  const today = studioDay(new Date());
  return {
    today,
    checkInCode: '4821',
    members: workspace.clients.map((client, index) => ({
      id: client.id,
      name: client.name,
      goal: client.goal,
      hasAccount: true,
      mobility: index % 2 ? null : { total: 50 + index * 7, assessedOn: today },
      lastSession: index % 3 ? { date: today, focus: 'Strength' } : null,
      checkedInAt: index < 2 ? new Date().toISOString() : null,
    })),
  };
}

function ScoreRing({ value, size = 64 }: { value: number; size?: number }) {
  const band = mobilityBand(value);
  return (
    <span
      className={s.ring}
      data-tone={band.tone}
      data-compact={size < 64 || undefined}
      style={{ '--value': value, '--size': `${size}px` } as React.CSSProperties}
      role="img"
      aria-label={`Mobility score ${value} out of 100, ${band.label}`}
    >
      <b>{value}</b>
      <small>{band.label}</small>
    </span>
  );
}

function Stepper({
  label,
  value,
  step,
  min = 0,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  min?: number;
  max: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className={s.stepper} role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Less ${label.toLowerCase()}`}
        onClick={() => onChange(Math.max(min, Math.round((value - step) * 10) / 10))}
      >
        <Minus size={16} aria-hidden="true" />
      </button>
      <input
        inputMode="decimal"
        aria-label={label}
        value={value}
        onChange={(event) => {
          const next = Number(event.target.value.replace(',', '.'));
          if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
        }}
      />
      {suffix && <span>{suffix}</span>}
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        onClick={() => onChange(Math.min(max, Math.round((value + step) * 10) / 10))}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function FloorSession({
  member,
  demo,
  onClose,
  onSaved,
}: {
  member: RosterMember;
  demo: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [id] = useState(sessionId);
  const [startedAt] = useState(() => new Date());
  const [now, setNow] = useState(() => Date.now());
  const [focus, setFocus] = useState('Strength');
  const [items, setItems] = useState<FloorExercise[]>([]);
  const [pick, setPick] = useState('');
  const [custom, setCustom] = useState('');
  const [energy, setEnergy] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [rest, setRest] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (rest === null) return;
    const timer = setTimeout(() => {
      if (rest <= 1) {
        navigator.vibrate?.([200, 100, 200]);
        setRest(null);
      } else setRest(rest - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [rest]);
  const elapsed = Math.floor((now - startedAt.getTime()) / 1000);
  const totals = floorTotals(items);
  const add = (exercise: string, name: string) =>
    setItems((current) => [
      ...current,
      { exercise, name, sets: [{ reps: 10, loadKg: null, seconds: null }] },
    ]);
  const update = (index: number, next: FloorExercise) =>
    setItems((current) => current.map((item, i) => (i === index ? next : item)));
  async function save() {
    setBusy(true);
    setError('');
    try {
      if (!demo)
        await fetchJson('/api/studio-floor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'session',
            id,
            memberId: member.id,
            date: studioDay(startedAt),
            startedAt: startedAt.toISOString(),
            endedAt: new Date().toISOString(),
            focus,
            exercises: items,
            energy,
            note,
          }),
        });
      toast.show(
        demo
          ? 'Sample studio: the session is not saved.'
          : `Session saved · ${totals.sets} sets · ${totals.reps} reps${totals.volume ? ` · ${totals.volume} kg moved` : ''}`,
        'success',
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The session could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`Floor session · ${member.name}`} onClose={onClose} wide>
      <div className={s.session}>
        <div className={s.sessionBar}>
          <span className={s.clock} aria-label="Session time">
            <Timer size={16} aria-hidden="true" />
            {String(Math.floor(elapsed / 60)).padStart(2, '0')}:
            {String(elapsed % 60).padStart(2, '0')}
          </span>
          <div className={s.chips} role="group" aria-label="Session focus">
            {FLOOR_FOCUS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={focus === value}
                onClick={() => setFocus(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
        {items.length === 0 && (
          <p className={s.hint}>Add the first exercise. Sets copy the previous set to save taps.</p>
        )}
        <ol className={s.exercises}>
          {items.map((item, index) => (
            <li key={`${item.exercise}-${index}`} className={s.exercise}>
              <header>
                <strong>{item.name}</strong>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </header>
              {item.sets.map((set, setIndex) => (
                <div className={s.setRow} key={setIndex}>
                  <span className={s.setNumber}>Set {setIndex + 1}</span>
                  <Stepper
                    label="Reps"
                    value={set.reps}
                    step={1}
                    max={500}
                    onChange={(reps) =>
                      update(index, {
                        ...item,
                        sets: item.sets.map((value, i) =>
                          i === setIndex ? { ...value, reps } : value,
                        ),
                      })
                    }
                  />
                  <Stepper
                    label="Load"
                    value={set.loadKg ?? 0}
                    step={2.5}
                    max={500}
                    suffix="kg"
                    onChange={(loadKg) =>
                      update(index, {
                        ...item,
                        sets: item.sets.map((value, i) =>
                          i === setIndex ? { ...value, loadKg: loadKg || null } : value,
                        ),
                      })
                    }
                  />
                  {item.sets.length > 1 && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove set ${setIndex + 1}`}
                      onClick={() =>
                        update(index, { ...item, sets: item.sets.filter((_, i) => i !== setIndex) })
                      }
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                className={s.addSet}
                disabled={item.sets.length >= 12}
                onClick={() =>
                  update(index, { ...item, sets: [...item.sets, { ...item.sets.at(-1)! }] })
                }
              >
                <Plus size={16} aria-hidden="true" /> Add set
              </button>
            </li>
          ))}
        </ol>
        <div className={s.addRow}>
          <label className={s.visuallyHidden} htmlFor={`${id}-pick`}>
            Add an exercise from the library
          </label>
          <select
            id={`${id}-pick`}
            value={pick}
            disabled={items.length >= 20}
            onChange={(event) => {
              const exercise = library.find((value) => value.id === event.target.value);
              if (exercise) add(exercise.id, exercise.name);
              setPick('');
            }}
          >
            <option value="">Add from the library…</option>
            {[...new Set(library.map((value) => value.group))].map((group) => (
              <optgroup key={group} label={group}>
                {library
                  .filter((value) => value.group === group)
                  .map((value) => (
                    <option key={value.id} value={value.id}>
                      {value.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <form
            className={s.customRow}
            onSubmit={(event) => {
              event.preventDefault();
              if (!custom.trim()) return;
              add(
                `custom-${custom.trim().toLowerCase().replace(/\W+/g, '-').slice(0, 30)}`,
                custom.trim(),
              );
              setCustom('');
            }}
          >
            <label className={s.visuallyHidden} htmlFor={`${id}-custom`}>
              Custom exercise name
            </label>
            <input
              id={`${id}-custom`}
              value={custom}
              maxLength={60}
              placeholder="Or type any exercise"
              onChange={(event) => setCustom(event.target.value)}
            />
            <button type="submit" className="button outline" disabled={items.length >= 20}>
              Add
            </button>
          </form>
        </div>
        <div className={s.restRow} role="group" aria-label="Rest timer">
          <span>
            <Timer size={16} aria-hidden="true" /> Rest
          </span>
          {[60, 90, 120].map((seconds) => (
            <button key={seconds} type="button" onClick={() => setRest(seconds)}>
              {seconds}s
            </button>
          ))}
          {rest !== null && (
            <b className={s.restLeft} role="timer" aria-live="off">
              {rest}s
            </b>
          )}
        </div>
        <div className={s.energy} role="group" aria-label="How did they feel?">
          <span>Energy</span>
          {ENERGY.map((face, index) => (
            <button
              key={face}
              type="button"
              aria-pressed={energy === index + 1}
              aria-label={`Energy ${index + 1} of 5`}
              onClick={() => setEnergy(index + 1)}
            >
              {face}
            </button>
          ))}
        </div>
        <label className={s.note}>
          Coach note
          <textarea
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Cues, wins, anything to remember next time"
          />
        </label>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <footer className={s.sessionFoot}>
          <span>
            {totals.sets} sets · {totals.reps} reps
            {totals.volume ? ` · ${totals.volume} kg` : ''}
          </span>
          <button
            type="button"
            className="button dark"
            disabled={busy || !items.length}
            onClick={() => void save()}
          >
            {busy ? 'Saving…' : 'Finish & save'}
          </button>
        </footer>
      </div>
    </Modal>
  );
}

function MobilityScreen({
  member,
  demo,
  onClose,
  onSaved,
}: {
  member: RosterMember;
  demo: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [scores, setScores] = useState<Partial<MobilityScores>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const complete = MOBILITY_TESTS.every((test) => scores[test.id] !== undefined);
  const total = complete ? mobilityScore(scores as MobilityScores) : null;
  async function save() {
    if (!complete) return;
    setBusy(true);
    setError('');
    try {
      if (!demo)
        await fetchJson('/api/studio-floor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'assess',
            memberId: member.id,
            assessedOn: studioDay(new Date()),
            scores,
            note,
          }),
        });
      toast.show(
        demo ? 'Sample studio: the screen is not saved.' : `Mobility score ${total} saved.`,
        'success',
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The screen could not be saved.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`Mobility screen · ${member.name}`} onClose={onClose} wide>
      <div className={s.screen}>
        <div className={s.screenHead}>
          {total !== null ? (
            <ScoreRing value={total} size={84} />
          ) : (
            <span className={s.ringEmpty}>
              {Object.keys(scores).length}/{MOBILITY_TESTS.length}
            </span>
          )}
          <p>
            Score each test on the worse side. <b>0</b> means it hurt: stop and refer before loading
            that pattern.
            {member.mobility && (
              <>
                {' '}
                Last score <b>{member.mobility.total}</b> on {member.mobility.assessedOn}.
              </>
            )}
          </p>
        </div>
        <ol className={s.tests}>
          {MOBILITY_TESTS.map((test) => (
            <li key={test.id}>
              <div>
                <strong>{test.name}</strong>
                <small>{test.area}</small>
              </div>
              <div className={s.levels} role="radiogroup" aria-label={test.name}>
                {test.levels.map((label, level) => (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={scores[test.id] === level}
                    data-level={level}
                    onClick={() => setScores((current) => ({ ...current, [test.id]: level }))}
                  >
                    <b>{level}</b>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ol>
        {complete && (
          <p className={s.focusNext}>
            Focus next:{' '}
            {mobilityFocus(scores as MobilityScores)
              .map((test) => `${test.name} (${test.area.toLowerCase()})`)
              .join(' and ') || 'keep it up, everything scored full marks'}
          </p>
        )}
        <label className={s.note}>
          Note
          <textarea
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <footer className={s.sessionFoot}>
          <span>{complete ? 'Ready to save' : 'Score all six tests'}</span>
          <button
            type="button"
            className="button dark"
            disabled={busy || !complete}
            onClick={() => void save()}
          >
            {busy ? 'Saving…' : 'Save screen'}
          </button>
        </footer>
      </div>
    </Modal>
  );
}

function History({ member, onClose }: { member: RosterMember; onClose: () => void }) {
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    fetchJson<MemberDetail>(`/api/studio-floor?memberId=${encodeURIComponent(member.id)}`)
      .then((data) => active && setDetail(data))
      .catch((e) => active && setError(e instanceof Error ? e.message : 'History unavailable.'));
    return () => {
      active = false;
    };
  }, [member.id]);
  const today = studioDay(new Date());
  const days = useMemo(
    () =>
      detail
        ? calendarDays([
            ...detail.attendance.map((date) => ({ date, kind: 'visit' as const })),
            ...detail.sessions.map((row) => ({ date: row.date, kind: 'session' as const })),
            ...detail.assessments.map((row) => ({
              date: row.assessedOn,
              kind: 'assessment' as const,
            })),
          ])
        : [],
    [detail],
  );
  return (
    <Modal title={`${member.name} · studio history`} onClose={onClose} wide>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {!detail && !error && <p className={s.hint}>Loading…</p>}
      {detail && (
        <div className={s.history}>
          <ActivityCalendar
            days={days}
            today={today}
            title="Visits and sessions"
            kinds={['visit', 'session', 'assessment']}
          />
          {detail.assessments.length > 0 && (
            <section className={s.trend} aria-label="Mobility scores">
              <h3>Mobility scores</h3>
              <ol>
                {[...detail.assessments].reverse().map((row) => (
                  <li key={row.id} style={{ '--value': row.total } as React.CSSProperties}>
                    <span>{row.total}</span>
                    <small>{row.assessedOn.slice(5)}</small>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <section className={s.sessionList} aria-label="Floor sessions">
            <h3>Floor sessions</h3>
            {!detail.sessions.length && <p className={s.hint}>No floor sessions logged yet.</p>}
            {detail.sessions.map((row) => {
              const totals = floorTotals(row.exercises);
              return (
                <details key={row.id}>
                  <summary>
                    <b>{row.date}</b> · {row.focus || 'Session'} · {totals.sets} sets
                    {totals.volume ? ` · ${totals.volume} kg` : ''}
                    {row.energy ? ` · ${ENERGY[row.energy - 1]}` : ''}
                  </summary>
                  <ul>
                    {row.exercises.map((exercise, index) => (
                      <li key={index}>
                        {exercise.name}:{' '}
                        {exercise.sets
                          .map((set) => `${set.reps}${set.loadKg ? ` × ${set.loadKg} kg` : ''}`)
                          .join(', ')}
                      </li>
                    ))}
                  </ul>
                  {row.note && <p>{row.note}</p>}
                </details>
              );
            })}
          </section>
        </div>
      )}
    </Modal>
  );
}

function FrontDesk({ code, onClose }: { code: string; onClose: () => void }) {
  useEffect(() => {
    const handle = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [onClose]);
  return (
    <div className={s.kiosk} role="dialog" aria-modal="true" aria-label="Front-desk visit code">
      <button type="button" className={s.kioskClose} aria-label="Close" onClick={onClose} autoFocus>
        <X size={24} aria-hidden="true" />
      </button>
      <GeezLogo tone="light" size="lg" animated />
      <p>Today’s studio visit code</p>
      <strong className={s.kioskCode}>
        {code.split('').map((digit, index) => (
          <span key={index} style={{ '--i': index } as React.CSSProperties}>
            {digit}
          </span>
        ))}
      </strong>
      <small>Open the Geez Squad app → My profile → Record visit, and type this code.</small>
    </div>
  );
}

export function StudioFloor({ workspace }: { workspace: WorkspaceData }) {
  const demo = workspace.demo;
  const [roster, setRoster] = useState<Roster | null>(() => (demo ? demoRoster(workspace) : null));
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<{
    kind: 'session' | 'screen' | 'history';
    member: RosterMember;
  } | null>(null);
  const [kiosk, setKiosk] = useState(false);
  const load = useCallback(async () => {
    if (demo) return;
    try {
      setRoster(await fetchJson<Roster>('/api/studio-floor'));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The studio floor could not be loaded.');
    }
  }, [demo]);
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);
  const closeKiosk = useCallback(() => setKiosk(false), []);
  const members = (roster?.members ?? []).filter((member) =>
    member.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const inToday = (roster?.members ?? []).filter((member) => member.checkedInAt);
  return (
    <div className={s.floor}>
      <PageHeading
        eyebrow="IN THE STUDIO"
        title="Studio floor"
        text="Log in-person sessions, score mobility and see who is in the studio today."
      />
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className={s.top}>
        <section className={s.codeCard} aria-labelledby="front-desk-title">
          <span id="front-desk-title">Today’s front-desk code</span>
          <strong aria-live="polite">{roster?.checkInCode ?? '····'}</strong>
          <p>Members type it in their app to check in. It changes every day.</p>
          <button
            type="button"
            className="button lime"
            disabled={!roster?.checkInCode}
            onClick={() => setKiosk(true)}
          >
            <Maximize2 size={16} aria-hidden="true" /> Show on the front desk
          </button>
        </section>
        <section className={s.todayCard} aria-labelledby="today-title">
          <span id="today-title">In the studio today</span>
          <strong>{inToday.length}</strong>
          {inToday.length ? (
            <ul className={s.faces}>
              {inToday.slice(0, 8).map((member, index) => (
                <li key={member.id} title={member.name}>
                  <Avatar name={member.name} index={index} small />
                </li>
              ))}
            </ul>
          ) : (
            <p>No studio visits recorded yet today.</p>
          )}
        </section>
      </div>
      <section className={s.roster} aria-labelledby="roster-title">
        <header>
          <h2 id="roster-title">Your members</h2>
          <div className={s.search}>
            <Search size={16} aria-hidden="true" />
            <label className={s.visuallyHidden} htmlFor="floor-search">
              Search members
            </label>
            <input
              id="floor-search"
              className={s.searchInput}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search members"
            />
          </div>
        </header>
        {roster && !roster.members.length && (
          <EmptyState
            title="No members assigned yet"
            text="Members you are the primary coach for appear here, with or without an app account."
          />
        )}
        <ul className={s.list}>
          {members.map((member, index) => (
            <li key={member.id} className={s.member}>
              <Avatar name={member.name} index={index} />
              <div className={s.memberText}>
                <strong>{member.name}</strong>
                <small>
                  {member.goal || 'No goal set'}
                  {member.lastSession ? ` · last session ${member.lastSession.date}` : ''}
                </small>
                <span className={s.badges}>
                  {member.checkedInAt && <span className={s.inBadge}>In today</span>}
                  {!member.hasAccount && <span className={s.plainBadge}>No app account</span>}
                </span>
              </div>
              {member.mobility ? (
                <ScoreRing value={member.mobility.total} size={52} />
              ) : (
                <span className={s.noScore}>No screen yet</span>
              )}
              <div className={s.actions}>
                <button
                  type="button"
                  className="button dark"
                  onClick={() => setMode({ kind: 'session', member })}
                >
                  <ClipboardPen size={16} aria-hidden="true" /> Session
                </button>
                <button
                  type="button"
                  className="button outline"
                  onClick={() => setMode({ kind: 'screen', member })}
                >
                  <Gauge size={16} aria-hidden="true" /> Mobility
                </button>
                {!demo && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`${member.name}: studio history`}
                    onClick={() => setMode({ kind: 'history', member })}
                  >
                    <CalendarDays size={18} aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {mode?.kind === 'session' && (
        <FloorSession
          member={mode.member}
          demo={demo}
          onClose={() => setMode(null)}
          onSaved={() => {
            setMode(null);
            void load();
          }}
        />
      )}
      {mode?.kind === 'screen' && (
        <MobilityScreen
          member={mode.member}
          demo={demo}
          onClose={() => setMode(null)}
          onSaved={() => {
            setMode(null);
            void load();
          }}
        />
      )}
      {mode?.kind === 'history' && <History member={mode.member} onClose={() => setMode(null)} />}
      {kiosk && roster?.checkInCode && <FrontDesk code={roster.checkInCode} onClose={closeKiosk} />}
    </div>
  );
}
