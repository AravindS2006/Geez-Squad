'use client';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LockKeyhole,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { agendaStats, type CoachDay } from '@/lib/coach-day';
import { addDays, studioToday } from '@/lib/studio-operations';
import { fetchJson } from '@/lib/client';
import { Avatar } from './ui';
import styles from './coach-day.module.css';

const endpoint = '/api/coach-day';
const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});
const dayLabel = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
type Mode = 'overview' | 'calendar' | 'follow-ups';
type Props = {
  mode: Mode;
  clientId?: string;
  profile: (id: string) => void;
  go: (view: string) => void;
  schedule: () => void;
  revision: number;
};
export function CoachDayPanel({ mode, clientId, profile, go, schedule, revision }: Props) {
  const [date, setDate] = useState(() => studioToday());
  const [span, setSpan] = useState('day');
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ url: string; data: CoachDay; now: number } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('open');
  const [person, setPerson] = useState(clientId ?? '');
  const [kind, setKind] = useState('task');
  const [notice, setNotice] = useState('');
  const [confirmId, setConfirmId] = useState('');
  const anchor = mode === 'calendar' ? date : studioToday();
  const first =
    span === 'month'
      ? anchor.slice(0, 8) + '01'
      : span === 'week'
        ? addDays(anchor, -((new Date(anchor).getUTCDay() + 6) % 7))
        : anchor;
  const days =
    span === 'month'
      ? new Date(Date.UTC(+first.slice(0, 4), +first.slice(5, 7), 0)).getUTCDate()
      : span === 'week'
        ? 7
        : 1;
  const url = endpoint + '?date=' + first + '&days=' + days;
  useEffect(() => {
    let current = true;
    const abort = new AbortController();
    async function refresh() {
      try {
        const data = await fetchJson<CoachDay>(url, { signal: abort.signal });
        if (current) {
          setResult({ data, url, now: Date.now() });
          setError('');
        }
      } catch (e) {
        if (current) {
          setResult(null);
          setError(e instanceof Error ? e.message : 'Unable to load coaching data.');
        }
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => {
      current = false;
      abort.abort();
      clearInterval(timer);
    };
  }, [url, version, revision]);
  const data = result?.url === url ? result.data : null;
  async function save(body: unknown, form?: HTMLFormElement) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await fetchJson(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (form) {
        setFilter(kind === 'note' ? 'notes' : 'open');
        setPerson(String(new FormData(form).get('userId') ?? ''));
        form.reset();
      }
      setConfirmId('');
      setVersion((v) => v + 1);
      setNotice('Changes saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void save({ action: kind, ...Object.fromEntries(new FormData(form)) }, form);
  }
  function move(direction: number) {
    setDate(
      span === 'month'
        ? direction > 0
          ? addDays(first, days)
          : addDays(first, -1)
        : addDays(first, days * direction),
    );
  }
  const follow = (id: string) => go('follow-ups&trainee=' + encodeURIComponent(id));
  const records =
    data?.records.filter(
      (r) =>
        (!person || person === r.userId) &&
        (filter === 'notes'
          ? r.kind === 'note'
          : r.kind === 'task' && Boolean(r.completedAt) === (filter === 'done')),
    ) ?? [];
  const clients = new Map(data?.clients.map((c) => [c.id, c]));
  const due = data?.records.filter((r) => !r.completedAt && r.dueOn && r.dueOn <= data.today) ?? [];
  return (
    <section className={styles.hub} aria-label="Coaching desk">
      {mode !== 'overview' && (
        <div className="page-heading">
          <div>
            <span className="eyebrow">DAILY COACHING</span>
            <h1>{mode === 'calendar' ? 'Training calendar' : 'Follow-ups & private notes'}</h1>
            <p>
              {mode === 'calendar'
                ? 'Your hosted sessions in studio time (IST).'
                : 'Only you can see these records while you have access to the client.'}
            </p>
          </div>
          {mode === 'calendar' && (
            <button className="button dark" onClick={schedule}>
              <Plus size={16} /> Schedule session
            </button>
          )}
        </div>
      )}
      {error && (
        <div role="alert">
          {error}{' '}
          <button className="button outline" onClick={() => setVersion((v) => v + 1)}>
            Retry
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && (
        <div className={styles.loading} role="status">
          Loading coaching desk…
        </div>
      )}
      {mode === 'calendar' && (
        <div className={styles.tools}>
          <select
            aria-label="Calendar range"
            value={span}
            onChange={(e) => setSpan(e.target.value)}
          >
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select>
          <button className="icon-button" aria-label="Previous period" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <input
            aria-label="Calendar date"
            type="date"
            value={date}
            min="1900-01-01"
            max="2100-12-31"
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid) setDate(e.target.value);
            }}
          />
          <button className="icon-button" aria-label="Next period" onClick={() => move(1)}>
            <ChevronRight />
          </button>
          <button className="button outline" onClick={() => setDate(studioToday())}>
            Today
          </button>
        </div>
      )}
      {result && data && mode === 'overview' && (
        <dl className={styles.metrics}>
          {agendaStats(data, result.now).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {data && mode !== 'follow-ups' && (
        <div className={mode === 'overview' ? styles.columns : undefined}>
          <section className={styles.card}>
            <header>
              <h2>
                {mode === 'overview'
                  ? 'Today’s schedule'
                  : dayLabel.format(new Date(first)) +
                    (days > 1 ? ' – ' + dayLabel.format(new Date(addDays(first, days - 1))) : '')}
              </h2>
              {mode === 'overview' && (
                <button className={styles.link} onClick={() => go('calendar')}>
                  <CalendarDays size={16} /> Calendar
                </button>
              )}
            </header>
            {mode === 'overview' && <p>{dayLabel.format(new Date(first))} · Studio time (IST)</p>}
            {!data.sessions.length && (
              <div className={styles.empty}>
                <CalendarDays size={28} />
                <strong>No sessions scheduled</strong>
                <button className="button outline" onClick={schedule}>
                  Add a session
                </button>
              </div>
            )}
            {data.sessions.map((s) => (
              <article className={styles.row} key={s.id}>
                <div className={styles.when}>
                  <strong>
                    {days > 1 && dayLabel.format(new Date(s.startsAt))}{' '}
                    {time.format(new Date(s.startsAt))}
                  </strong>
                  <small>
                    {s.duration} min · {s.status}
                  </small>
                </div>
                <div className={styles.details}>
                  <strong>{s.title}</strong>
                  {s.plan && <p>{s.plan}</p>}
                  {s.participants.map((p) => {
                    const c = clients.get(p.id);
                    return c ? (
                      <div key={p.id}>
                        <button className={styles.link} onClick={() => profile(p.id)}>
                          <Avatar small name={c.name} />
                          {c.name}
                        </button>
                        <p>{[c.goal, !s.plan && c.plan].filter(Boolean).join(' · ')}</p>
                        <div className={styles.tools}>
                          <button className={styles.link} onClick={() => follow(p.id)}>
                            Follow up
                          </button>
                          {c.nutrition !== 'private' && (
                            <button
                              className={styles.link}
                              onClick={() => go('nutrition&trainee=' + encodeURIComponent(p.id))}
                            >
                              Nutrition
                            </button>
                          )}
                          <button
                            className={styles.link}
                            onClick={() => go('floor&log=' + encodeURIComponent(c.memberId))}
                          >
                            Log workout
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p key={p.id}>{p.name}</p>
                    );
                  })}
                </div>
                <a className="button outline" href={'/studio/' + encodeURIComponent(s.id)}>
                  {s.status === 'completed' ? 'Review' : 'Open studio'}
                  <ArrowUpRight size={15} />
                </a>
              </article>
            ))}
          </section>
          {mode === 'overview' && (
            <section className={styles.card}>
              <header>
                <h2>Due for follow-up</h2>
                <button className={styles.link} onClick={() => go('follow-ups')}>
                  Manage <ArrowUpRight size={16} />
                </button>
              </header>
              {!due.length && (
                <div className={styles.empty}>
                  <CheckCircle2 size={28} />
                  <strong>You’re up to date</strong>
                  <button className="button outline" onClick={() => go('follow-ups')}>
                    Add follow-up
                  </button>
                </div>
              )}
              {due.slice(0, 4).map((r) => (
                <button className={styles.due} key={r.id} onClick={() => follow(r.userId)}>
                  <small>
                    {r.priority === 'high' ? 'High priority · ' : ''}
                    {r.dueOn} · {clients.get(r.userId)?.name}
                  </small>
                  <strong>{r.title}</strong>
                </button>
              ))}
            </section>
          )}
        </div>
      )}
      {data && mode === 'follow-ups' && (
        <div className={styles.columns}>
          <section className={styles.card}>
            <header>
              <h2>My records</h2>
              <LockKeyhole size={17} />
            </header>
            <div className={styles.tools}>
              <select
                aria-label="Filter by client"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
              >
                <option value="">All clients</option>
                {data.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Record status"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="open">Open tasks</option>
                <option value="done">Completed</option>
                <option value="notes">Private notes</option>
              </select>
            </div>
            {!records.length && <p className={styles.empty}>No records in this view.</p>}
            {records.map((r) => (
              <article key={r.id} className={styles.record}>
                <button className={styles.link} onClick={() => profile(r.userId)}>
                  {clients.get(r.userId)?.name} <ArrowUpRight size={15} />
                </button>
                <h3>{r.title}</h3>
                <small>
                  {r.kind === 'task'
                    ? (r.priority === 'high' ? 'High priority · ' : '') + 'Due ' + r.dueOn
                    : dayLabel.format(new Date(r.createdAt))}
                </small>
                <p>{r.notes}</p>
                <div className={styles.tools}>
                  {r.kind === 'task' && (
                    <button
                      disabled={busy}
                      className="button outline"
                      onClick={() => save({ action: 'complete', id: r.id, done: !r.completedAt })}
                    >
                      {r.completedAt ? <RotateCcw size={16} /> : <CheckCircle2 size={16} />}
                      {r.completedAt ? 'Reopen' : 'Complete'}
                    </button>
                  )}
                  {confirmId === r.id ? (
                    <>
                      <button
                        className="button outline"
                        disabled={busy}
                        onClick={() => save({ action: 'delete', id: r.id })}
                      >
                        Confirm deletion
                      </button>
                      <button className={styles.link} onClick={() => setConfirmId('')}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      className="icon-button"
                      aria-label={'Delete ' + r.title}
                      onClick={() => setConfirmId(r.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
          <form className={styles.card} onSubmit={create}>
            <h2>New record</h2>
            {!data.clients.length ? (
              <p>No active linked clients available.</p>
            ) : (
              <fieldset disabled={busy}>
                <label>
                  Type
                  <select
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value);
                      setFilter(e.target.value === 'task' ? 'open' : 'notes');
                    }}
                  >
                    <option value="task">Follow-up</option>
                    <option value="note">Private note</option>
                  </select>
                </label>
                <label>
                  Client
                  <select required name="userId" key={person} defaultValue={person}>
                    <option value="">Choose client</option>
                    {data.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Title
                  <input
                    name="title"
                    required
                    maxLength={120}
                    placeholder="What needs attention?"
                  />
                </label>
                {kind === 'task' && (
                  <>
                    <label>
                      Due date (IST)
                      <input type="date" required name="dueOn" defaultValue={data.today} />
                    </label>
                    <label>
                      Priority
                      <select name="priority">
                        <option value="normal">Normal</option>
                        <option value="high">High</option>
                      </select>
                    </label>
                  </>
                )}
                <label>
                  Coaching notes
                  <textarea rows={4} name="notes" maxLength={1600} />
                </label>
                <button className="button dark">
                  {busy ? 'Saving…' : kind === 'task' ? 'Save follow-up' : 'Save private note'}
                </button>
              </fieldset>
            )}
          </form>
        </div>
      )}
    </section>
  );
}
