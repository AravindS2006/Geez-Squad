'use client';
/**
 * Administration → Site visitors: how many people visited the public site today, in the last
 * 7 days and in the last 30 days. Anonymous and cookie-free (see src/lib/site-analytics.ts).
 * The demo workspace shows fixed sample numbers.
 */
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchJson } from '@/lib/client';
import { sampleVisitorCounts, type VisitorCounts } from '@/lib/site-analytics';
import { PageHeading } from './ui';
import s from './site-traffic.module.css';

type Loaded = { visitors: VisitorCounts; landing: boolean; at: string };

const number = (value: number) => value.toLocaleString('en-IN');

export function SiteTraffic({ demo = false }: { demo?: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (demo) {
      const now = new Date();
      setLoaded({ visitors: sampleVisitorCounts(now), landing: true, at: now.toISOString() });
      return;
    }
    setBusy(true);
    try {
      const data = await fetchJson<{
        visitors: VisitorCounts;
        landing: boolean;
        generatedAt: string;
      }>('/api/site-analytics');
      setLoaded({ visitors: data.visitors, landing: data.landing, at: data.generatedAt });
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Visitor numbers could not be loaded.');
    } finally {
      setBusy(false);
    }
  }, [demo]);
  // First load, then a refresh every minute while the tab is visible.
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const every = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [load]);

  const tiles = loaded
    ? [
        { label: 'Today', value: loaded.visitors.visitorsToday },
        { label: 'Last 7 days', value: loaded.visitors.visitors7 },
        { label: 'Last 30 days', value: loaded.visitors.visitors30 },
      ]
    : [];
  return (
    <div className={s.traffic}>
      <PageHeading
        eyebrow="ADMINISTRATION"
        title="Site visitors"
        text="How many people visit your public site. Anonymous and cookie-free."
        action={
          !demo && (
            <button
              type="button"
              className={s.refresh}
              aria-label="Refresh visitor numbers"
              disabled={busy}
              onClick={() => void load()}
            >
              <RefreshCw size={16} aria-hidden="true" data-spin={busy || undefined} />
            </button>
          )
        }
      />
      {demo && (
        <p className="inline-notice">
          Sample numbers for the demo studio. Your own numbers fill in as people visit your home
          page.
        </p>
      )}
      {!demo && loaded && !loaded.landing && (
        <p className="inline-notice">
          Your studio does not own the public home page on this site, so there are no visitors to
          show here.
        </p>
      )}
      {error && (
        <p className="inline-notice" role="alert">
          {error}{' '}
          <button type="button" className="text-link" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {!loaded && !error && <p className={s.loading}>Loading visitor numbers…</p>}
      {loaded && (
        <>
          <div className={s.kpis} role="list" aria-label="Visitors">
            {tiles.map((tile) => (
              <div
                key={tile.label}
                className={s.kpi}
                role="listitem"
                aria-label={`${tile.label}: ${number(tile.value)} ${tile.value === 1 ? 'visitor' : 'visitors'}`}
              >
                <span className={s.kpiLabel}>{tile.label}</span>
                <strong>{number(tile.value)}</strong>
                <span className={s.kpiUnit}>{tile.value === 1 ? 'visitor' : 'visitors'}</span>
              </div>
            ))}
          </div>
          <p className={s.note}>
            A person counts once per day, however many pages they open. Someone who comes back on
            another day counts again on that day. Days follow studio time (IST). Search engines,
            link previews and browsers that ask not to be tracked are not counted. Updated{' '}
            {new Date(loaded.at).toLocaleTimeString('en-IN', {
              hour: 'numeric',
              minute: '2-digit',
            })}
            .
          </p>
        </>
      )}
    </div>
  );
}
