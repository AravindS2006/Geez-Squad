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

  const latest = result?.days[0];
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
                  {result.coach && (
                    <button
                      type="button"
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
                  <button
                    type="button"
                    className="button"
                    onClick={() => save({ action: 'revoke' })}
                  >
                    Stop all sharing
                  </button>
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
