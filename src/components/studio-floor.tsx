'use client';
/**
 * Coach logbook (the "floor" view): the coach's replacement for the paper notebook, for online
 * and studio clients. Today's front-desk check-in code (with a full-screen view for the
 * reception tablet), who is in the studio today, and for each member the session logger
 * (`coach-logbook.tsx`), the food logger, the six-test Geez mobility screen and their history.
 */
import { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardPen,
  Gauge,
  Maximize2,
  Search,
  Utensils,
  X,
} from 'lucide-react';
import { fetchJson } from '@/lib/client';
import {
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
import { describeSets } from '@/lib/coach-logbook';
import { GeezLogo } from './geez-logo';
import { LogSession, MealLog } from './coach-logbook';
import { QuestHost } from './quest-host';
import { MobilityComparison } from './mobility-comparison';
import { compareMobility } from '@/lib/mobility-comparison';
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
  lastSession: { date: string; focus: string; mode?: string } | null;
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
    mode?: string;
  }[];
  attendance: string[];
};

const ENERGY = ['😮‍💨', '😐', '🙂', '💪', '🔥'];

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
        {Object.values(scores).includes(0) ? (
          <p className="inline-error">
            Stop any painful movement. Refer the member to a qualified health professional before
            repeating it.
          </p>
        ) : (
          complete && (
            <p className={s.focusNext}>
              Focus next:{' '}
              {mobilityFocus(scores as MobilityScores)
                .map((test) => `${test.name} (${test.area.toLowerCase()})`)
                .join(' and ') || 'keep it up, everything scored full marks'}
            </p>
          )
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

function History({
  member,
  onClose,
  onLogSession,
}: {
  member: RosterMember;
  onClose: () => void;
  onLogSession: () => void;
}) {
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
    <Modal title={`${member.name} · logbook history`} onClose={onClose} wide>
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
          <MobilityComparison comparison={compareMobility(detail.assessments)} />
          <section className={s.sessionList} aria-label="Logged sessions">
            <h3>Logged sessions</h3>
            {!detail.sessions.length && <p className={s.hint}>No sessions logged yet.</p>}
            {detail.sessions.map((row) => {
              const totals = floorTotals(row.exercises);
              return (
                <details key={row.id}>
                  <summary>
                    <b>{row.date}</b> · {row.mode === 'online' ? 'Online' : 'Studio'} ·{' '}
                    {row.focus || 'Session'} · {totals.sets} sets
                    {totals.volume ? ` · ${totals.volume} kg` : ''}
                    {row.energy ? ` · ${ENERGY[row.energy - 1]}` : ''}
                  </summary>
                  <ul>
                    {row.exercises.map((exercise, index) => (
                      <li key={index}>
                        {exercise.name}: {describeSets(exercise)}
                      </li>
                    ))}
                  </ul>
                  {row.note && <p>{row.note}</p>}
                </details>
              );
            })}
          </section>
          <footer className={s.sessionFoot}>
            <span>{detail.sessions.length} logged</span>
            <button type="button" className="button dark" onClick={onLogSession}>
              <ClipboardPen size={16} aria-hidden="true" /> Log session
            </button>
          </footer>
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

export function StudioFloor({
  workspace,
  logMember,
}: {
  workspace: WorkspaceData;
  logMember?: string | null;
}) {
  const requested = useRef(logMember);
  const demo = workspace.demo;
  const [roster, setRoster] = useState<Roster | null>(() => (demo ? demoRoster(workspace) : null));
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(40);
  const [query, setQuery] = useState('');
  const [attendanceFilter, setAttendanceFilter] = useState<'all' | 'today'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<{
    kind: 'session' | 'food' | 'screen' | 'history';
    member: RosterMember;
  } | null>(null);
  const [kiosk, setKiosk] = useState(false);
  const load = useCallback(async () => {
    if (demo) return;
    try {
      const next = await fetchJson<Roster>('/api/studio-floor');
      setRoster(next);
      const match = next.members.find((m) => m.id === requested.current);
      if (match) {
        requested.current = null;
        setSelectedId(match.id);
        setMode({ kind: 'session', member: match });
      }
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
  const allMembers = roster?.members ?? [];
  const inToday = allMembers.filter((member) => member.checkedInAt);
  const normalizedQuery = query.trim().toLowerCase();
  const activeFilter = attendanceFilter === 'today' && inToday.length > 0 ? 'today' : 'all';
  const members = allMembers.filter((member) => {
    if (activeFilter === 'today' && !member.checkedInAt) return false;
    if (!normalizedQuery) return true;
    return member.name.toLowerCase().includes(normalizedQuery);
  });
  const selectedMember = allMembers.find((member) => member.id === selectedId) ?? null;
  const selectedIndex = selectedMember
    ? Math.max(
        0,
        allMembers.findIndex((member) => member.id === selectedMember.id),
      )
    : 0;
  const statusText = !roster
    ? ''
    : members.length
      ? `Showing ${Math.min(limit, members.length)} of ${members.length} ${members.length === 1 ? 'member' : 'members'}${selectedMember ? ` · ${selectedMember.name} selected` : ''}`
      : normalizedQuery
        ? 'No matching members. Try another name.'
        : '';
  return (
    <div className={s.floor}>
      <PageHeading
        eyebrow="COACHING"
        title="Coach logbook"
        text="Search a member, select them, and log in a tap."
        action={<QuestHost />}
      />
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className={s.workspace}>
        <section className={s.roster} aria-labelledby="roster-title">
          <header className={s.rosterHead}>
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
                onChange={(event) => {
                  setLimit(40);
                  setQuery(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && members.length === 1) {
                    event.preventDefault();
                    setSelectedId(members[0]!.id);
                  }
                }}
                placeholder="Search members"
              />
            </div>
            {inToday.length > 0 && (
              <div className={s.filterChips} role="group" aria-label="Filter members">
                <button
                  type="button"
                  aria-pressed={activeFilter === 'all'}
                  onClick={() => {
                    setLimit(40);
                    setAttendanceFilter('all');
                  }}
                >
                  All ({allMembers.length})
                </button>
                <button
                  type="button"
                  aria-pressed={activeFilter === 'today'}
                  onClick={() => {
                    setLimit(40);
                    setAttendanceFilter('today');
                  }}
                >
                  In today ({inToday.length})
                </button>
              </div>
            )}
          </header>
          <div className={s.listHead}>
            <h2 id="roster-title">Your members</h2>
            {roster && (
              <p role="status" className={s.hint}>
                {statusText}
              </p>
            )}
          </div>
          {roster && !allMembers.length && (
            <EmptyState
              title="No members assigned yet"
              text="Members you are the primary coach for appear here, with or without an app account."
            />
          )}
          <ul className={s.list}>
            {members.slice(0, limit).map((member, index) => {
              const isSelected = selectedMember?.id === member.id;
              return (
                <li key={member.id} className={s.member}>
                  <button
                    type="button"
                    className={s.memberBtn}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(member.id)}
                  >
                    <Avatar name={member.name} index={index} />
                    <span className={s.memberText}>
                      <strong>{member.name}</strong>
                      <small>
                        {member.goal || 'No goal set'}
                        {member.lastSession
                          ? ` · last ${member.lastSession.mode === 'online' ? 'online ' : ''}${member.lastSession.date}`
                          : ''}
                      </small>
                      {(member.checkedInAt || !member.hasAccount) && (
                        <span className={s.badges}>
                          {member.checkedInAt && <span className={s.inBadge}>In today</span>}
                          {!member.hasAccount && (
                            <span className={s.plainBadge}>No app account</span>
                          )}
                        </span>
                      )}
                    </span>
                    {member.mobility && (
                      <span
                        className={s.scorePill}
                        aria-label={`Mobility score ${member.mobility.total}`}
                      >
                        {member.mobility.total}
                      </span>
                    )}
                    <span className={s.selectMark} aria-hidden="true">
                      {isSelected ? <Check size={18} /> : <ChevronRight size={18} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {limit < members.length && (
            <button
              className="button outline"
              type="button"
              onClick={() => setLimit((n) => n + 40)}
            >
              Show more members
            </button>
          )}
        </section>
        <aside
          className={s.memberPane}
          data-open={selectedMember ? 'true' : 'false'}
          aria-label="Selected member"
        >
          {selectedMember ? (
            <div className={s.selectedCard}>
              <div className={s.selectedHead}>
                <Avatar name={selectedMember.name} index={selectedIndex} />
                <div className={s.memberText}>
                  <strong>{selectedMember.name}</strong>
                  <small>
                    {selectedMember.goal || 'No goal set'}
                    {selectedMember.lastSession
                      ? ` · last ${selectedMember.lastSession.mode === 'online' ? 'online ' : ''}session ${selectedMember.lastSession.date}`
                      : ' · no sessions logged yet'}
                  </small>
                  {(selectedMember.checkedInAt || !selectedMember.hasAccount) && (
                    <span className={s.badges}>
                      {selectedMember.checkedInAt && <span className={s.inBadge}>In today</span>}
                      {!selectedMember.hasAccount && (
                        <span className={s.plainBadge}>No app account</span>
                      )}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Clear selected member"
                  onClick={() => setSelectedId(null)}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <div className={s.selectedMeta}>
                {selectedMember.mobility ? (
                  <>
                    <ScoreRing value={selectedMember.mobility.total} size={52} />
                    <span className={s.hint}>
                      Mobility screen {selectedMember.mobility.assessedOn}
                    </span>
                  </>
                ) : (
                  <span className={s.noScore}>No mobility screen yet</span>
                )}
              </div>
              <button
                type="button"
                className={`button dark ${s.primaryLog}`}
                onClick={() => setMode({ kind: 'session', member: selectedMember })}
              >
                <ClipboardPen size={16} aria-hidden="true" /> Log session
              </button>
              <div className={s.secondaryActions}>
                <button
                  type="button"
                  className="button outline"
                  onClick={() => setMode({ kind: 'food', member: selectedMember })}
                >
                  <Utensils size={16} aria-hidden="true" /> Food
                </button>
                <button
                  type="button"
                  className="button outline"
                  onClick={() => setMode({ kind: 'screen', member: selectedMember })}
                >
                  <Gauge size={16} aria-hidden="true" /> Mobility
                </button>
                {!demo && (
                  <button
                    type="button"
                    className="button outline"
                    aria-label={`${selectedMember.name}: studio history`}
                    onClick={() => setMode({ kind: 'history', member: selectedMember })}
                  >
                    <CalendarDays size={16} aria-hidden="true" /> History
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className={s.paneEmpty}>
              <strong>Pick a member</strong>
              <p>
                Select someone from the list to log a session, record food, score mobility, or open
                their history.
              </p>
            </div>
          )}
        </aside>
      </div>
      <details className={s.desk}>
        <summary>Front desk{roster && ` · ${inToday.length} in today`}</summary>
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
      </details>
      {mode?.kind === 'session' && (
        <LogSession
          member={mode.member}
          demo={demo}
          onClose={() => setMode(null)}
          onSaved={() => {
            setMode(null);
            void load();
          }}
        />
      )}
      {mode?.kind === 'food' && (
        <MealLog member={mode.member} demo={demo} onClose={() => setMode(null)} />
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
      {mode?.kind === 'history' && (
        <History
          member={mode.member}
          onClose={() => setMode(null)}
          onLogSession={() => setMode({ kind: 'session', member: mode.member })}
        />
      )}
      {kiosk && roster?.checkInCode && <FrontDesk code={roster.checkInCode} onClose={closeKiosk} />}
    </div>
  );
}
