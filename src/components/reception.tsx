'use client';
import { useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client';
import { Avatar, PageHeading } from './ui';
import s from './reception.module.css';

type Roster = {
  today: string;
  visits: number;
  more: boolean;
  manageBookings: boolean;
  members: { id: string; name: string; suffix: string; visited: boolean; endsOn: string | null }[];
  classes: {
    id: string;
    title: string;
    startsAt: string;
    seats: number;
    bookings: { memberId: string; status: string }[];
  }[];
};
export function Reception() {
  const [query, setQuery] = useState('');
  const [data, setData] = useState<Roster | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [revision, refresh] = useState(0);
  const [classId, selectClass] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const result = await fetchJson<Roster>('/api/reception?q=' + encodeURIComponent(query), {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setData(result);
      } catch (e) {
        if (!controller.signal.aborted) {
          setData(null);
          setError(e instanceof Error ? e.message : 'Cannot load reception.');
        }
      }
    }
    const delay = setTimeout(load, 250);
    const timer = setInterval(load, 30000);
    return () => {
      controller.abort();
      clearTimeout(delay);
      clearInterval(timer);
    };
  }, [query, revision]);
  async function save(memberId: string, status?: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fetchJson('/api/reception', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          status ? { action: 'booking', memberId, classId, status } : { action: 'visit', memberId },
        ),
      });
      setNotice(status ? 'Class roster updated.' : 'Visit recorded.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setData(null);
      refresh((n) => n + 1);
      setBusy(false);
    }
  }
  const selected = data?.classes.find((c) => c.id === classId);
  return (
    <div className={s.desk}>
      <PageHeading
        eyebrow="SALIGRAMAM"
        title="Reception"
        text="Search for a member to check them in. Clear the search to see today’s visitors."
      />
      <section className={s.panel}>
        <div className={s.head}>
          <h2>Visits today</h2>
          <strong>{data?.visits ?? '…'}</strong>
        </div>
        <label>
          Member name or last four phone digits
          <input
            type="search"
            value={query}
            disabled={busy}
            onChange={(e) => {
              setQuery(e.target.value);
              setData(null);
              setError('');
              setNotice('');
            }}
          />
        </label>
        {data?.manageBookings && (
          <label>
            Studio class · Chennai time
            <select
              value={selected?.id ?? ''}
              disabled={busy}
              onChange={(e) => {
                selectClass(e.target.value);
                setError('');
                setNotice('');
              }}
            >
              <option value="">Check-in only</option>
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ·{' '}
                  {new Date(c.startsAt).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}{' '}
                  · {c.seats} left
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <p role="status">
          {notice ||
            (!data && !error
              ? 'Loading…'
              : data?.more
                ? 'Showing 30 results. Narrow your search.'
                : data && !data.members.length
                  ? query
                    ? 'No matching members.'
                    : 'No visits yet.'
                  : '')}
        </p>
        {data?.members.map((m, i) => {
          const booking = selected?.bookings.find((b) => b.memberId === m.id);
          return (
            <article key={m.id}>
              <Avatar name={m.name} index={i} small />
              <div>
                <strong>
                  {m.name} {m.suffix && '· ••' + m.suffix}
                </strong>
                <small>{m.endsOn ? 'Valid through ' + m.endsOn : 'No active plan today'}</small>
              </div>
              <button
                className="button dark"
                disabled={busy || m.visited || !m.endsOn}
                onClick={() => save(m.id)}
              >
                {m.visited ? 'Checked in' : 'Check in'}
              </button>
              {selected && (
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() =>
                    save(m.id, booking ? 'cancelled' : selected.seats ? 'booked' : 'waitlisted')
                  }
                >
                  {booking
                    ? booking.status === 'waitlisted'
                      ? 'Leave waitlist'
                      : 'Cancel booking'
                    : selected.seats
                      ? 'Book place'
                      : 'Join waitlist'}
                </button>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
