'use client';
import { useState } from 'react';
import { CalendarDays, User, Users } from 'lucide-react';
import { MAX_CLASS_CLIENTS } from '@/lib/class-policy';
import { localDateTime, parseSessionTime } from '@/lib/session-timing';
import { MAX_REPEAT_WEEKS, weeklyOccurrences } from '@/lib/studio-operations';
import type { ClassView, WorkspaceData } from '@/lib/types';
import { Avatar } from './ui';
import { useTimeFormat } from './time-provider';

export function ScheduleForm({
  data,
  session,
  busy,
  onSubmit,
}: {
  data: WorkspaceData;
  session?: ClassView | null;
  busy: boolean;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const { timeZone } = useTimeFormat();
  // 1-on-1 is the default way Geez Squad coaches; a small squad tops out at five trainees.
  const [mode, setMode] = useState<'solo' | 'squad'>(
    session && session.capacity > 1 ? 'squad' : 'solo',
  );
  const [selected, setSelected] = useState<string[]>(session?.participants.map((p) => p.id) ?? []);
  const [allClients, setAllClients] = useState(false);
  const [search, setSearch] = useState('');
  const [timeError, setTimeError] = useState('');
  const [capacity, setCapacity] = useState(
    Math.min(
      MAX_CLASS_CLIENTS,
      session?.capacity ?? Math.max(1, Math.min(MAX_CLASS_CLIENTS, data.clients.length)),
    ),
  );
  const selectedCount = allClients ? data.clients.length : selected.length;
  const next = session ? new Date(session.startsAt) : new Date(Date.now() + 3600000);
  const [local, setLocal] = useState(() => localDateTime(next));
  const [duration, setDuration] = useState(session?.duration ?? 30);
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const startsAt = parseSessionTime(local, session?.startsAt);
  const seriesDates =
    !session && repeatWeeks > 1 && startsAt ? weeklyOccurrences(startsAt, repeatWeeks) : [];
  function pick(id: string, checked: boolean) {
    if (mode === 'solo') {
      setAllClients(false);
      setSelected(checked ? [id] : []);
      setCapacity(1);
      return;
    }
    const current = allClients ? data.clients.map((client) => client.id) : selected;
    const updated = checked
      ? [...new Set([...current, id])]
      : current.filter((value) => value !== id);
    setAllClients(false);
    setSelected(updated);
    setCapacity((value) => Math.max(value, updated.length));
  }
  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (!startsAt) {
          setTimeError(
            'Choose a valid local time. This time may not exist because the clocks change.',
          );
          return;
        }
        if (Date.parse(startsAt) < Date.now() - 60000) {
          setTimeError('Choose a future start time.');
          return;
        }
        setTimeError('');
        const soloName = data.clients.find((c) => c.id === selected[0])?.name;
        const title =
          String(form.get('title') ?? '').trim() ||
          (mode === 'solo' && soloName
            ? `1-on-1 · ${soloName}`.slice(0, 80)
            : 'Small squad session');
        onSubmit({
          action: session ? 'updateClass' : 'createClass',
          ...(session
            ? { id: session.id, expectedVersion: session.editVersion ?? '0'.repeat(64) }
            : {}),
          title,
          hostId: form.get('hostId') || undefined,
          startsAt,
          duration,
          capacity: mode === 'solo' ? 1 : Math.max(capacity, selected.length, 1),
          planId: form.get('planId') || (session ? null : undefined),
          participantIds: selected,
          includeAllClients: mode === 'squad' && allClients,
          ...(session || repeatWeeks === 1 ? {} : { repeatWeeks }),
        });
      }}
    >
      <div className="session-mode" role="radiogroup" aria-label="Session type">
        {(
          [
            ['solo', '1-on-1 coaching', 'One trainee, your full attention.'],
            ['squad', 'Small squad', `Two to ${MAX_CLASS_CLIENTS} trainees in one call.`],
          ] as const
        ).map(([value, label, hint]) => (
          <label key={value} className="session-mode-option" data-selected={mode === value}>
            <span className="session-mode-icon" aria-hidden="true">
              {value === 'solo' ? <User size={20} /> : <Users size={20} />}
            </span>
            <span>
              <strong>{label}</strong>
              <small>{hint}</small>
            </span>
            <input
              type="radio"
              name="sessionMode"
              value={value}
              checked={mode === value}
              onChange={() => {
                setMode(value);
                setAllClients(false);
                if (value === 'solo') {
                  setSelected((current) => current.slice(0, 1));
                  setCapacity(1);
                } else setCapacity((current) => Math.max(2, current));
              }}
            />
          </label>
        ))}
      </div>
      <div className="form-two">
        {data.permissions?.admin && (
          <label>
            Session host
            <select name="hostId" defaultValue={session?.coachId ?? data.user.id}>
              {data.coaches?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Session title
          <input
            name="title"
            required={mode === 'squad'}
            minLength={2}
            maxLength={80}
            defaultValue={session?.title}
            placeholder={mode === 'solo' ? '1-on-1 · trainee name' : 'Mobility & strength squad'}
          />
        </label>
        <label>
          Workout plan
          <select name="planId" defaultValue={session?.planId ?? ''}>
            <option value="">Choose at session time</option>
            {data.plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date &amp; time
          <input
            name="startsAt"
            type="datetime-local"
            value={local}
            onChange={(event) => {
              setLocal(event.target.value);
              setTimeError('');
            }}
            required
          />
        </label>
        <label>
          Duration (minutes)
          <input
            name="duration"
            type="number"
            min={10}
            max={120}
            value={duration}
            onChange={(event) => setDuration(Number(event.target.value))}
            required
          />
        </label>
        {mode === 'squad' && (
          <label>
            Squad size (max {MAX_CLASS_CLIENTS})
            <input
              name="capacity"
              type="number"
              min={2}
              max={MAX_CLASS_CLIENTS}
              value={capacity}
              onChange={(event) => setCapacity(Number(event.target.value))}
              required
            />
          </label>
        )}
        {!session && (
          <label>
            Repeats
            <select
              name="repeatWeeks"
              value={repeatWeeks}
              onChange={(event) => setRepeatWeeks(Number(event.target.value))}
            >
              <option value={1}>Does not repeat</option>
              {[2, 4, 8, MAX_REPEAT_WEEKS].map((weeks) => (
                <option key={weeks} value={weeks}>
                  Weekly for {weeks} weeks
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {timeError && (
        <p className="inline-error" role="alert">
          {timeError}
        </p>
      )}
      {startsAt && duration > 0 && duration <= 120 && (
        <p className="microcopy">
          Starts{' '}
          {new Date(startsAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
          {' · Ends '}
          {new Date(Date.parse(startsAt) + duration * 60000).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
          {' · '}
          {
            new Intl.DateTimeFormat('en-IN', { timeZoneName: 'longOffset' })
              .formatToParts(new Date(startsAt))
              .find((part) => part.type === 'timeZoneName')?.value
          }
        </p>
      )}
      {seriesDates.length > 1 && (
        <p className="microcopy">
          Schedules {seriesDates.length} weekly sessions through{' '}
          {new Date(seriesDates[seriesDates.length - 1]).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
          . Saved all-or-none after checking coach leave and overlapping classes; each date can then
          be edited or cancelled on its own.
        </p>
      )}
      <p className="microcopy">
        Times use {timeZone}. Trainees join a normal video call; you get a detailed report for each
        of them when the session ends.
        {session && ' Changes apply only to this session date and update enrolled calendars.'}
      </p>
      <h3 className="participant-heading">
        {mode === 'solo' ? 'Choose your trainee' : 'Squad trainees'}{' '}
        <span className="subtle">
          {selectedCount} of {mode === 'solo' ? 1 : MAX_CLASS_CLIENTS} selected
        </span>
      </h3>
      {mode === 'squad' && !!data.clients.length && (
        <div className="session-client-actions">
          <label>
            <input
              type="checkbox"
              checked={allClients}
              disabled={data.clients.length > MAX_CLASS_CLIENTS}
              onChange={(event) => {
                setAllClients(event.target.checked);
                setSelected([]);
                if (event.target.checked)
                  setCapacity((value) => Math.max(value, data.clients.length));
              }}
            />{' '}
            Include all trainees
          </label>
          <button
            type="button"
            className="text-action"
            onClick={() => {
              setSelected([]);
              setAllClients(false);
            }}
          >
            Clear selection
          </button>
        </div>
      )}
      {data.clients.length > 8 && (
        <label>
          Find a client
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search names"
          />
        </label>
      )}
      <div className="participant-picker">
        {data.clients
          .filter((client) => client.name.toLowerCase().includes(search.toLowerCase()))
          .map((client, index) => (
            <label key={client.id}>
              <Avatar name={client.name} small index={index} />
              <span className="participant-name">{client.name}</span>
              <input
                type={mode === 'solo' ? 'radio' : 'checkbox'}
                name={mode === 'solo' ? 'soloTrainee' : undefined}
                checked={allClients || selected.includes(client.id)}
                disabled={
                  mode === 'squad' &&
                  !allClients &&
                  !selected.includes(client.id) &&
                  selected.length >= MAX_CLASS_CLIENTS
                }
                onChange={(event) => pick(client.id, event.target.checked)}
              />
            </label>
          ))}
      </div>
      {!data.clients.length && (
        <p className="inline-notice">
          Add clients in Members and ask them to accept their studio request. You can schedule a
          solo rehearsal now.
        </p>
      )}
      {mode === 'squad' && selectedCount > capacity && (
        <p role="alert">Increase the squad size or remove trainees before saving.</p>
      )}
      <button
        className="button dark"
        disabled={
          busy ||
          (mode === 'squad' && selectedCount > capacity) ||
          selectedCount > MAX_CLASS_CLIENTS
        }
      >
        <CalendarDays size={17} />
        {busy
          ? 'Saving…'
          : session
            ? 'Save session changes'
            : repeatWeeks > 1
              ? `Schedule ${repeatWeeks} weekly sessions`
              : 'Schedule session'}
      </button>
      {session && session.status === 'scheduled' && (
        <div className="session-client-actions">
          {!confirmCancel ? (
            <button
              type="button"
              className="button outline"
              disabled={busy}
              onClick={() => setConfirmCancel(true)}
            >
              Cancel this session
            </button>
          ) : (
            <>
              <span className="microcopy" role="alert">
                Cancel only this occurrence? Enrolled trainees will no longer be able to join it.
              </span>
              <button
                type="button"
                className="button outline"
                disabled={busy}
                onClick={() => setConfirmCancel(false)}
              >
                Keep session
              </button>
              <button
                type="button"
                className="button dark"
                disabled={busy}
                onClick={() =>
                  onSubmit({
                    action: 'classControl',
                    id: session.id,
                    control: 'cancel',
                  })
                }
              >
                {busy ? 'Cancelling…' : 'Confirm cancel'}
              </button>
            </>
          )}
        </div>
      )}
    </form>
  );
}
