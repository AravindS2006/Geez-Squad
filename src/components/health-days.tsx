'use client';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Activity, Copy, Eye, EyeOff, Smartphone } from 'lucide-react';
import Link from 'next/link';
import {
  formatShortcutSample,
  localIsoDate,
  manualHealthFile,
  shortcutAuthHeader,
  shortcutEndpoint,
  SHORTCUT_SOURCE,
  SHORTCUT_SYNC_DAYS,
} from '@/lib/apple-shortcut';
import { healthFile, type HealthFile, type HealthChange } from '@/lib/health-import';
import {
  formatActiveKcal,
  formatSleepMinutes,
  formatSteps,
  HEALTH_TREND_DAYS,
  healthTrend,
  type HealthTrend,
  type HealthTrendMetric,
} from '@/lib/health-trend';
import s from './health-days.module.css';

type Day = {
  date: string;
  steps?: number | null;
  sleepMinutes?: number | null;
  activeKcal?: number | null;
};
type RecordDay = Day & { id: string; source: string; shared: boolean };
type Result = {
  sync?: { pairedAt: string | null; syncedAt: string | null; expiresAt: string } | null;
  days: RecordDay[];
  coach: { id: string; name: string } | null;
};
type ShortcutCredential = {
  endpoint: string;
  https: boolean;
  token: string;
  expiresAt: string;
};

const activityDate = (date: string) => new Date(`${date}T12:00:00Z`);
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const dayNumberFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', timeZone: 'UTC' });
const dayMonthYearFmt = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const fullDateFmt = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function rangeLabel(start: string, end: string) {
  const first = dayMonthYearFmt.format(activityDate(start));
  if (start === end) return first;
  return `${first} – ${dayMonthYearFmt.format(activityDate(end))}`;
}

const TREND_ROWS: {
  key: HealthTrendMetric;
  label: string;
  format: (value: number | null) => string;
  tableValue: (value: number | null) => string;
}[] = [
  {
    key: 'steps',
    label: 'Steps',
    format: (value) => formatSteps(value),
    tableValue: (value) => (value === null ? 'No data' : `${formatSteps(value)} steps`),
  },
  {
    key: 'sleepMinutes',
    label: 'Sleep',
    format: (value) => formatSleepMinutes(value),
    tableValue: (value) => (value === null ? 'No data' : formatSleepMinutes(value)),
  },
  {
    key: 'activeKcal',
    label: 'Active kcal',
    format: (value) => formatActiveKcal(value),
    tableValue: (value) => (value === null ? 'No data' : `${formatActiveKcal(value)} kcal`),
  },
];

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

function HealthTrendChart({ trend }: { trend: HealthTrend }) {
  const range = rangeLabel(trend.start, trend.end);
  return (
    <figure className={s.trend}>
      <figcaption className={s.trendCaption}>
        <strong>{HEALTH_TREND_DAYS}-day activity</strong>
        <span>{range}</span>
      </figcaption>
      <div className={s.trendRows} aria-hidden="true">
        {TREND_ROWS.map((row) => {
          const values = trend.points
            .map((point) => point[row.key])
            .filter((value) => value !== null);
          const max = Math.max(1, ...values);
          const average = values.length
            ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
            : null;
          return (
            <div className={s.trendRow} data-metric={row.key} key={row.key}>
              <div className={s.trendLabel}>
                <span>{row.label}</span>
                <span>
                  {average === null
                    ? 'No data'
                    : values.length === 1
                      ? '1 day recorded'
                      : `Avg ${row.format(average)} · ${values.length} days`}
                </span>
              </div>
              <div className={s.bars}>
                {trend.points.map((point) => {
                  const value = point[row.key];
                  const title = `${fullDateFmt.format(activityDate(point.date))}: ${
                    value === null ? 'No data' : row.format(value)
                  }`;
                  return (
                    <span className={s.barCol} key={point.date} title={title}>
                      {value === null ? (
                        <span className={s.missing} />
                      ) : value === 0 ? (
                        <span className={s.zero} />
                      ) : (
                        <span
                          className={s.bar}
                          style={{ height: `${Math.max(6, (value / max) * 100)}%` }}
                        />
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className={s.dayAxis} aria-hidden="true">
        {trend.points.map((point) => (
          <span key={point.date}>
            {weekdayFmt.format(activityDate(point.date))}
            <b>{dayNumberFmt.format(activityDate(point.date))}</b>
          </span>
        ))}
      </div>
      <ul className={s.trendLegend} aria-hidden="true">
        <li>
          <i data-kind="recorded" /> Recorded
        </li>
        <li>
          <i data-kind="zero" /> Zero
        </li>
        <li>
          <i data-kind="missing" /> No data
        </li>
      </ul>
      <table className={s.srOnly}>
        <caption>
          Phone activity for {HEALTH_TREND_DAYS} calendar days, {range}
        </caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {TREND_ROWS.map((row) => (
              <th scope="col" key={row.key}>
                {row.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {trend.points.map((point) => (
            <tr key={point.date}>
              <th scope="row">{fullDateFmt.format(activityDate(point.date))}</th>
              {TREND_ROWS.map((row) => (
                <td key={row.key}>{row.tableValue(point[row.key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function formatExpiry(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString();
}

export function HealthDays({ userId, own }: { userId: string; own: boolean }) {
  const ids = useId();
  const [result, setResult] = useState<Result>();
  const [file, setFile] = useState<HealthFile>();
  const [message, setMessage] = useState('');
  const [pairing, setPairing] = useState('');
  const [shortcut, setShortcut] = useState<ShortcutCredential>();
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const today = localIsoDate();
  const [manualDate, setManualDate] = useState(today);
  const [manualSource, setManualSource] = useState<HealthFile['source']>(SHORTCUT_SOURCE);
  const [manualSteps, setManualSteps] = useState('');
  const [manualSleepHours, setManualSleepHours] = useState('');
  const [manualSleepMinutes, setManualSleepMinutes] = useState('');
  const [manualKcal, setManualKcal] = useState('');

  useEffect(() => {
    if (!own) return;
    const update = () => setRefresh((v) => v + 1);
    window.addEventListener('focus', update);
    const timer = pairing && !result?.sync?.pairedAt ? setInterval(update, 10000) : undefined;
    return () => {
      window.removeEventListener('focus', update);
      clearInterval(timer);
    };
  }, [own, pairing, result?.sync?.pairedAt]);

  useEffect(() => {
    if (!pairing) return;
    const timer = setTimeout(() => setPairing(''), 600000);
    return () => clearTimeout(timer);
  }, [pairing]);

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

  async function copyText(value: string, successText: string, fallbackText: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(successText);
    } catch {
      setMessage(fallbackText);
    }
  }

  async function save(body: HealthChange) {
    setBusy(true);
    try {
      const r = await fetch('/api/health-days', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      const { code, token, expiresAt } = await r.json();
      if (body.action === 'import' || body.action === 'delete') setFile(undefined);
      if (body.action === 'connect') {
        setShortcut(undefined);
        setShowKey(false);
        setPairing(window.location.origin + '/api/health-sync#' + code);
      }
      if (body.action === 'shortcut') {
        setPairing('');
        setShowKey(false);
        if (typeof token === 'string' && typeof expiresAt === 'string') {
          setShortcut({
            endpoint: shortcutEndpoint(window.location.origin),
            https: window.location.protocol === 'https:',
            token,
            expiresAt,
          });
        }
        setMessage('iPhone Shortcut key created. Copy the endpoint and Authorization header now.');
      } else {
        if (body.action === 'disconnect' || body.action === 'delete') {
          setPairing('');
          setShortcut(undefined);
          setShowKey(false);
        }
        setMessage('Activity settings saved.');
      }
      setRefresh((v) => v + 1);
      return true;
    } catch {
      if (body.action === 'share') {
        setSelection(undefined);
        setRefresh((v) => v + 1);
      }
      setMessage('Could not save. Check your dates and coach assignment and try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitManual(e: FormEvent) {
    e.preventDefault();
    const { file: parsed, error } = manualHealthFile({
      date: manualDate,
      source: manualSource,
      steps: manualSteps,
      sleepHours: manualSleepHours,
      sleepMinutes: manualSleepMinutes,
      activeKcal: manualKcal,
    });
    if (error || !parsed) {
      setMessage(error ?? 'Check your values and try again.');
      return;
    }
    const ok = await save({ action: 'import', file: parsed });
    if (ok) {
      setManualSteps('');
      setManualSleepHours('');
      setManualSleepMinutes('');
      setManualKcal('');
      setMessage('Saved privately.');
    }
  }

  const [selection, setSelection] = useState<{ result: Result; ids: string[] }>();
  const days = result?.days.filter((day) => own || day.shared) ?? [];
  const latest = days[0];
  const privateIds = days.filter((day) => !day.shared).map((day) => day.id);
  const selected =
    selection && selection.result === result
      ? selection.ids.filter((id) => privateIds.includes(id))
      : [];
  const coach = result?.coach;
  const sampleJson = formatShortcutSample(manualDate || today);
  const authHeader = shortcut ? shortcutAuthHeader(shortcut.token) : '';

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
      {latest && <HealthTrendChart trend={healthTrend(days)} />}
      {result && (
        <details>
          <summary>{own ? 'Manage activity' : 'View shared days'}</summary>
          {own && (
            <fieldset disabled={busy}>
              <div className={s.panel}>
                <strong>Automatic sync</strong>
                <p>
                  Connect Android Health Connect through the companion app, or connect iPhone Apple
                  Health using Apple Shortcuts. New and changed daily totals start private. One
                  connection stays active for {SHORTCUT_SYNC_DAYS} days.
                </p>
                {result.sync?.pairedAt ? (
                  <p>
                    {result.sync.syncedAt
                      ? 'Last synced ' + new Date(result.sync.syncedAt).toLocaleString() + '. '
                      : 'Phone paired. Waiting for daily totals. '}
                    Expires {formatExpiry(result.sync.expiresAt)}. Disconnecting revokes access
                    immediately.
                  </p>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button dark"
                      onClick={() => save({ action: 'connect' })}
                    >
                      {result.sync ? 'Replace pairing code' : 'Create pairing code'}
                    </button>
                    {pairing && result.sync && (
                      <>
                        <label htmlFor={`${ids}-pair`}>
                          Paste this private code into your companion within 10 minutes. Never share
                          it.
                        </label>
                        <input
                          id={`${ids}-pair`}
                          className={s.input}
                          readOnly
                          value={pairing}
                          onFocus={(e) => e.currentTarget.select()}
                        />
                        <button
                          type="button"
                          className="button"
                          onClick={() =>
                            copyText(
                              pairing,
                              'Pairing code copied.',
                              'Select and copy the code above.',
                            )
                          }
                        >
                          Copy pairing code
                        </button>
                      </>
                    )}
                  </>
                )}
                {result.sync && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => save({ action: 'disconnect' })}
                  >
                    {result.sync.pairedAt ? 'Disconnect phone' : 'Cancel pairing'}
                  </button>
                )}
              </div>

              <div className={s.panel}>
                <div className={s.subHeading}>
                  <Smartphone size={16} aria-hidden />
                  <strong>iPhone via Apple Shortcuts (no app install)</strong>
                </div>
                <p>
                  No Apple Developer account needed. Generate a dedicated upload-only key valid for{' '}
                  {SHORTCUT_SYNC_DAYS} days. It is never placed in a URL, cannot read your account,
                  and replaces any existing paired phone or Shortcut key.
                </p>
                <button
                  type="button"
                  className={result.sync?.pairedAt ? 'button' : 'button dark'}
                  onClick={() => {
                    if (
                      result.sync?.pairedAt &&
                      !window.confirm(
                        'Replace your current phone sync connection with a new iPhone Shortcut key? The previous key or phone will stop working immediately.',
                      )
                    )
                      return;
                    void save({ action: 'shortcut' });
                  }}
                >
                  {result.sync ? 'Replace with Shortcut key' : 'Create iPhone Shortcut key'}
                </button>

                {shortcut && (
                  <div className={s.secretBox}>
                    <p className={s.warning}>
                      Expires {formatExpiry(shortcut.expiresAt)}. Copy now — this key is shown once,
                      never stored in this browser, and never included in URLs. Disconnect phone
                      above to revoke it anytime.
                    </p>

                    <div className={s.field}>
                      <label htmlFor={`${ids}-endpoint`}>Endpoint URL (POST)</label>
                      <div className={s.inlineRow}>
                        <input
                          id={`${ids}-endpoint`}
                          className={s.input}
                          readOnly
                          value={shortcut.endpoint}
                          onFocus={(e) => e.currentTarget.select()}
                        />
                        <button
                          type="button"
                          className="button"
                          onClick={() =>
                            copyText(
                              shortcut.endpoint,
                              'Endpoint URL copied.',
                              'Select and copy the endpoint URL above.',
                            )
                          }
                        >
                          <Copy size={15} aria-hidden /> Copy endpoint
                        </button>
                      </div>
                      {!shortcut.https && (
                        <small>
                          Use your studio’s deployed HTTPS URL when setting up Apple Shortcuts.
                        </small>
                      )}
                    </div>

                    <div className={s.field}>
                      <label htmlFor={`${ids}-auth`}>Authorization header</label>
                      <div className={s.inlineRow}>
                        <input
                          id={`${ids}-auth`}
                          className={s.input}
                          type={showKey ? 'text' : 'password'}
                          readOnly
                          autoComplete="off"
                          spellCheck={false}
                          value={authHeader}
                          onFocus={(e) => e.currentTarget.select()}
                        />
                        <button
                          type="button"
                          className="button"
                          aria-pressed={showKey}
                          onClick={() => setShowKey((v) => !v)}
                        >
                          {showKey ? (
                            <>
                              <EyeOff size={15} aria-hidden /> Hide
                            </>
                          ) : (
                            <>
                              <Eye size={15} aria-hidden /> Show
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          className="button"
                          onClick={() =>
                            copyText(
                              authHeader,
                              'Authorization header copied.',
                              'Show the header, then select and copy it.',
                            )
                          }
                        >
                          <Copy size={15} aria-hidden /> Copy Authorization
                        </button>
                      </div>
                    </div>

                    <div className={s.field}>
                      <label htmlFor={`${ids}-sample`}>Example JSON body (HealthFile v1)</label>
                      <pre id={`${ids}-sample`} className={s.code}>
                        {sampleJson}
                      </pre>
                      <button
                        type="button"
                        className="button"
                        onClick={() =>
                          copyText(
                            sampleJson,
                            'Example JSON copied.',
                            'Select and copy the JSON example above.',
                          )
                        }
                      >
                        <Copy size={15} aria-hidden /> Copy JSON example
                      </button>
                    </div>

                    <ol className={s.steps}>
                      <li>
                        In Apple <strong>Shortcuts</strong>, read today’s Steps, Sleep (asleep
                        minutes), and Active Energy from Health. Omit any metric you don’t track.
                      </li>
                      <li>
                        Add <strong>Get Contents of URL</strong>, set Method to{' '}
                        <strong>POST</strong>, and paste the Endpoint URL above (no key in the URL).
                      </li>
                      <li>
                        Add headers <code>Authorization</code> (paste the copied header) and{' '}
                        <code>Content-Type: application/json</code>. Keep cookies off.
                      </li>
                      <li>
                        Set Request Body to JSON matching the example above (<code>version: 1</code>
                        , <code>source: &quot;Apple Health&quot;</code>, <code>days</code> array).
                      </li>
                      <li>
                        Create a daily <strong>Personal Automation</strong> (Time of Day,{' '}
                        <strong>Run Immediately</strong>) to run your shortcut.
                      </li>
                    </ol>

                    <button
                      type="button"
                      className="button"
                      onClick={() => {
                        setShortcut(undefined);
                        setShowKey(false);
                        setMessage('Shortcut key hidden from screen.');
                      }}
                    >
                      Hide key
                    </button>
                  </div>
                )}

                <Link href="/companion">Get Android APK &amp; iPhone Shortcuts guide</Link>
              </div>
            </fieldset>
          )}

          <fieldset disabled={busy}>
            {own && coach && privateIds.length > 0 && (
              <strong>Choose private records to share with {coach.name}</strong>
            )}
            {days.map((d) => (
              <div className={s.row} key={d.id}>
                {own && coach && !d.shared ? (
                  <label className={s.daySelect}>
                    <input
                      type="checkbox"
                      checked={selected.includes(d.id)}
                      onChange={(e) =>
                        setSelection({
                          result,
                          ids: e.target.checked
                            ? [...selected, d.id]
                            : selected.filter((id) => id !== d.id),
                        })
                      }
                    />
                    {d.date} · {d.source} · Private
                  </label>
                ) : (
                  <small>
                    {d.date} · {d.source} {own && (d.shared ? '· Shared' : '· Private')}
                  </small>
                )}
                <Metrics day={d} />
              </div>
            ))}
            {own && coach && privateIds.length > 0 && (
              <div className={s.actions}>
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    setSelection({
                      result,
                      ids: selected.length === privateIds.length ? [] : privateIds,
                    })
                  }
                >
                  {selected.length === privateIds.length ? 'Clear selection' : 'Select all'}
                </button>
                <button
                  type="button"
                  className="button dark"
                  disabled={!selected.length}
                  onClick={() => save({ action: 'share', coachId: coach.id, ids: selected })}
                >
                  Share {selected.length} selected {selected.length === 1 ? 'day' : 'days'} with{' '}
                  {coach.name}
                </button>
              </div>
            )}
            {own && latest && (
              <button type="button" className="button" onClick={() => save({ action: 'revoke' })}>
                Stop all sharing
              </button>
            )}
          </fieldset>
          {own && (
            <fieldset disabled={busy}>
              <form className={s.panel} onSubmit={submitManual}>
                <strong>Enter a day manually</strong>
                <p>
                  Quick fallback if you skip Shortcuts. Leave any metric blank instead of entering
                  0. Saved records start private.
                </p>
                <div className={s.gridTwo}>
                  <div className={s.field}>
                    <label htmlFor={`${ids}-date`}>Date</label>
                    <input
                      id={`${ids}-date`}
                      className={s.input}
                      type="date"
                      max={today}
                      required
                      value={manualDate}
                      onChange={(e) => setManualDate(e.target.value)}
                    />
                  </div>
                  <div className={s.field}>
                    <label htmlFor={`${ids}-source`}>Source</label>
                    <select
                      id={`${ids}-source`}
                      className={s.input}
                      value={manualSource}
                      onChange={(e) => setManualSource(e.target.value as HealthFile['source'])}
                    >
                      <option value="Apple Health">Apple Health</option>
                      <option value="Health Connect">Health Connect</option>
                    </select>
                  </div>
                </div>
                <div className={s.gridFour}>
                  <div className={s.field}>
                    <label htmlFor={`${ids}-steps`}>Steps</label>
                    <input
                      id={`${ids}-steps`}
                      className={s.input}
                      type="text"
                      inputMode="numeric"
                      placeholder="e.g. 6500"
                      value={manualSteps}
                      onChange={(e) => setManualSteps(e.target.value)}
                    />
                  </div>
                  <div className={s.field}>
                    <label htmlFor={`${ids}-sleep-h`}>Sleep hours</label>
                    <input
                      id={`${ids}-sleep-h`}
                      className={s.input}
                      type="text"
                      inputMode="numeric"
                      placeholder="e.g. 7"
                      value={manualSleepHours}
                      onChange={(e) => setManualSleepHours(e.target.value)}
                    />
                  </div>
                  <div className={s.field}>
                    <label htmlFor={`${ids}-sleep-m`}>Sleep min</label>
                    <input
                      id={`${ids}-sleep-m`}
                      className={s.input}
                      type="text"
                      inputMode="numeric"
                      placeholder="e.g. 15"
                      value={manualSleepMinutes}
                      onChange={(e) => setManualSleepMinutes(e.target.value)}
                    />
                  </div>
                  <div className={s.field}>
                    <label htmlFor={`${ids}-kcal`}>Active kcal</label>
                    <input
                      id={`${ids}-kcal`}
                      className={s.input}
                      type="text"
                      inputMode="numeric"
                      placeholder="e.g. 280"
                      value={manualKcal}
                      onChange={(e) => setManualKcal(e.target.value)}
                    />
                  </div>
                </div>
                <button type="submit" className="button dark">
                  Save day privately
                </button>
              </form>

              <label>
                Import a JSON file manually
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
                  <button
                    type="button"
                    className="button dark"
                    onClick={() => save({ action: 'import', file })}
                  >
                    Save privately
                  </button>
                  <button type="button" className="button" onClick={() => setFile(undefined)}>
                    Cancel
                  </button>
                </div>
              )}
              {latest && (
                <>
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          'Disconnect sync and delete all imported phone records from Geez Squad? This cannot be undone.',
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
