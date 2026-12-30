'use client';
import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import Link from 'next/link';
import { healthFile, type HealthFile } from '@/lib/health-import';
import s from './health-days.module.css';

type Day = {
  date: string;
  steps?: number | null;
  sleepMinutes?: number | null;
  activeKcal?: number | null;
};
type RecordDay = Day & { id: string; source: string; shared: boolean };
type Result = { days: RecordDay[]; coach: { id: string; name: string } | null };
function Metrics({ day }: { day: Day }) {
  const sleep = day.sleepMinutes;
  return (
    <div className={s.metrics}>
      <span>
        <strong>{day.steps?.toLocaleString('en-IN') ?? '—'}</strong>Steps
      </span>
      <span>
        <strong>{sleep == null ? '—' : Math.floor(sleep / 60) + 'h ' + (sleep % 60) + 'm'}</strong>
        Sleep
      </span>
      <span>
        <strong>{day.activeKcal ?? '—'}</strong>Active kcal
      </span>
    </div>
  );
}
export function HealthDays({ userId, own }: { userId: string; own: boolean }) {
  const [result, setResult] = useState<Result>();
  const [file, setFile] = useState<HealthFile>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const url = '/api/health-days?userId=' + encodeURIComponent(userId);
  useEffect(() => {
    let active = true;
    fetch(url, { cache: 'no-store' })
      .then(async (r) => {
        if (!active) return;
        if (!own && r.status === 404) return setResult({ days: [], coach: null });
        if (!r.ok) throw Error();
        const value = await r.json();
        if (active) setResult(value);
      })
      .catch(() => {
        if (active) setMessage('Could not load phone activity. Try again later.');
      });
    return () => {
      active = false;
    };
  }, [url, refresh, own]);
  async function save(body: object) {
    setBusy(true);
    try {
      const r = await fetch('/api/health-days', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      setFile(undefined);
      setResult(undefined);
      setRefresh((v) => v + 1);
      setMessage('Activity settings saved.');
    } catch {
      setMessage('Could not save. Check your dates and coach assignment and try again.');
    } finally {
      setBusy(false);
    }
  }
  const latest = result?.days[0];
  return (
    <section className={s.card}>
      <div className={s.heading}>
        <Activity size={18} aria-hidden />
        <strong>Phone activity</strong>
        {latest && <span>{latest.date}</span>}
      </div>
      {latest ? (
        <>
          <Metrics day={latest} />
          <small>
            {latest.source} · {own && !latest.shared ? 'Private' : 'Shared with coach'}
          </small>
        </>
      ) : (
        result && (
          <p>
            {own
              ? 'Import daily totals from your phone. You choose what to share.'
              : 'No phone activity shared.'}
          </p>
        )
      )}
      {result && (
        <details>
          <summary>{own ? 'Manage activity' : 'View shared days'}</summary>
          {result.days.map((d) => (
            <div className={s.row} key={d.id}>
              <small>
                {d.date} · {d.source} {own && (d.shared ? '· Shared' : '· Private')}
              </small>
              <Metrics day={d} />
            </div>
          ))}
          {own && (
            <fieldset disabled={busy}>
              <Link href="/companion" className="button">
                Get the phone companion
              </Link>
              <label>
                Choose the JSON file saved by the Geez Health Connect companion
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={async (e) => {
                    const selected = e.target.files?.[0];
                    e.target.value = '';
                    setFile(undefined);
                    setMessage('');
                    if (!selected) return;
                    try {
                      if (selected.size > 15000) throw Error();
                      setFile(healthFile.parse(JSON.parse(await selected.text())));
                    } catch {
                      setMessage(
                        'Choose a valid Geez daily totals file with up to 31 unique days.',
                      );
                    }
                  }}
                />
              </label>
              {file && (
                <div>
                  <strong>Preview · {file.source}</strong>
                  {file.days.map((day) => (
                    <div key={day.date}>
                      {day.date}
                      <Metrics day={day} />
                    </div>
                  ))}
                  <p>
                    Matching dates from this source will be replaced and made private. Other days
                    stay unchanged.
                  </p>
                  <button className="button dark" onClick={() => save({ action: 'import', file })}>
                    Save privately
                  </button>
                  <button className="button" onClick={() => setFile(undefined)}>
                    Cancel
                  </button>
                </div>
              )}
              {latest && (
                <>
                  {result.coach && (
                    <button
                      className="button"
                      onClick={() =>
                        save({
                          action: 'share',
                          coachId: result.coach!.id,
                          ids: result.days.map((d) => d.id),
                        })
                      }
                    >
                      Share all {result.days.length} displayed records with {result.coach.name}
                    </button>
                  )}
                  <button className="button" onClick={() => save({ action: 'revoke' })}>
                    Stop all sharing
                  </button>
                  <button
                    className="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          'Delete all imported phone records from Geez Squad? This cannot be undone.',
                        )
                      )
                        void save({ action: 'delete' });
                    }}
                  >
                    Delete all imports
                  </button>
                </>
              )}
            </fieldset>
          )}
        </details>
      )}
      <div role="status">{message}</div>
    </section>
  );
}
