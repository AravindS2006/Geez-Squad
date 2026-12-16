'use client';
import { useState, useEffect, type FormEvent } from 'react';
import { assetStates, resourceCommand, shiftStates, type Resources } from '@/lib/studio-resources';
import { addDays, money, studioToday } from '@/lib/studio-operations';
import { fetchJson } from '@/lib/client';
import { PageHeading } from './ui';
import s from './studio-resources.module.css';

export function StudioResources() {
  const today = studioToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [data, setData] = useState<Resources | null>(null);
  const [tab, setTab] = useState('Shifts');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, refresh] = useState(0);
  const [selected, select] = useState('');
  const [date, setDate] = useState(today);
  const url = '/api/studio-resources?month=' + month;
  useEffect(() => {
    const controller = new AbortController();
    fetchJson<Resources>(url, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [url, revision]);
  const employee =
    data?.staff.find((row) => row.id === selected) ??
    data?.staff.find((row) => row.status === 'active');
  const shift = employee?.days.find((row) => row.date === date);
  const pay = employee?.pay?.[0];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const cost = (key: string) => Math.round(Number(values[key]) * 100);
    const command = resourceCommand.safeParse(
      values.action === 'shift'
        ? { ...values, staffId: employee?.id, date }
        : values.action === 'pay'
          ? {
              action: 'pay',
              staffId: employee?.id,
              month,
              salaryPaise: cost('salary'),
              commissionPaise: cost('commission'),
              paid: values.paid === 'on',
            }
          : values.action === 'service'
            ? { ...values, costPaise: cost('costPaise'), id: crypto.randomUUID() }
            : values,
    );
    if (!command.success) {
      setError(command.error.issues[0].message);
      return;
    }
    if (
      command.data.action === 'pay' &&
      command.data.paid &&
      !window.confirm(
        'Confirm payment already made to ' +
          employee?.name +
          ' for ' +
          month +
          ' of ' +
          money(command.data.salaryPaise + command.data.commissionPaise) +
          '? This locks the record.',
      )
    )
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fetchJson(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(command.data),
      });
      setNotice('Saved.');
      setData(null);
      refresh((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.page}>
      <PageHeading
        eyebrow="STUDIO OPERATIONS"
        title="Staff & equipment"
        text="Manage the team calendar, monthly pay and maintenance in Chennai time."
      />
      <div className={s.tabs}>
        {['Shifts', 'Equipment', ...(data?.owner ? ['Pay'] : [])].map((t) => (
          <button
            key={t}
            type="button"
            disabled={busy}
            className={'button ' + (tab === t ? 'dark' : 'outline')}
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              setError('');
              setNotice('');
            }}
          >
            {t}
          </button>
        ))}
        <label>
          Month
          <input
            type="month"
            value={month}
            disabled={busy}
            onChange={(e) => {
              if (!e.target.value) return;
              setMonth(e.target.value);
              setDate(e.target.value + '-01');
              setData(null);
              setNotice('');
              setError('');
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      <p role="status">{!data && !error ? 'Loading records…' : notice}</p>
      {data && tab !== 'Equipment' && (
        <section className={s.card}>
          <label>
            Staff member
            <select
              disabled={busy}
              value={employee?.id ?? ''}
              onChange={(e) => {
                select(e.target.value);
                setNotice('');
                setError('');
              }}
            >
              {data.staff.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                  {row.status === 'active' ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </label>
          {!employee && <p>Add active staff in Team to start.</p>}
          {employee && tab === 'Shifts' && (
            <>
              <h2>
                {employee.days.filter((d) => d.status === 'Present').length} days present ·{' '}
                {employee.days.filter((d) => d.status === 'On leave').length} on leave
              </h2>
              <p>One shift per person each day. Select a saved date to make a correction.</p>
              <form key={employee.id + date} onSubmit={submit}>
                <input type="hidden" name="action" value="shift" />
                <label>
                  Date
                  <input
                    type="date"
                    required
                    value={date}
                    min={month + '-01'}
                    max={addDays(addDays(month + '-01', 32).slice(0, 7) + '-01', -1)}
                    onChange={(e) => {
                      if (e.target.value.startsWith(month)) setDate(e.target.value);
                    }}
                  />
                </label>
                <label>
                  Start
                  <input type="time" name="start" required defaultValue={shift?.start ?? '06:00'} />
                </label>
                <label>
                  Finish
                  <input
                    type="time"
                    name="finish"
                    required
                    defaultValue={shift?.finish ?? '14:00'}
                  />
                </label>
                <label>
                  Status
                  <select name="status" defaultValue={shift?.status}>
                    {shiftStates.map((state) => (
                      <option key={state}>{state}</option>
                    ))}
                  </select>
                </label>
                <button className="button dark" disabled={busy || employee.status !== 'active'}>
                  Save shift
                </button>
              </form>
              {employee.days.map((day) => (
                <button
                  type="button"
                  className={s.row}
                  key={day.date}
                  onClick={() => setDate(day.date)}
                >
                  <strong>{day.date}</strong>
                  <span>
                    {day.start} – {day.finish}
                  </span>
                  {day.status}
                </button>
              ))}
            </>
          )}
          {employee && tab === 'Pay' && data.owner && (
            <>
              <h2>
                {pay ? money(pay.salaryPaise + pay.commissionPaise) : 'No pay recorded'} · {month}
              </h2>
              <p>
                This register records salary and commissions in INR. Payments must be made
                separately.
              </p>
              {pay?.paidOn ? (
                <p>
                  Paid on {pay.paidOn} · Salary {money(pay.salaryPaise)} · Commission{' '}
                  {money(pay.commissionPaise)}
                </p>
              ) : (
                <form key={employee.id + month} onSubmit={submit}>
                  <input type="hidden" name="action" value="pay" />
                  <label>
                    Salary (₹)
                    <input
                      type="number"
                      name="salary"
                      step="0.01"
                      min="0"
                      required
                      defaultValue={pay ? pay.salaryPaise / 100 : ''}
                    />
                  </label>
                  <label>
                    Commission (₹)
                    <input
                      type="number"
                      name="commission"
                      step="0.01"
                      min="0"
                      required
                      defaultValue={(pay?.commissionPaise ?? 0) / 100}
                    />
                  </label>
                  <label>
                    <span>
                      <input type="checkbox" name="paid" /> Mark paid
                    </span>
                  </label>
                  <button disabled={busy || employee.status !== 'active'} className="button dark">
                    Save pay record
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      )}
      {data && tab === 'Equipment' && (
        <>
          <section className={s.card}>
            <h2>
              {data.assets.filter((a) => a.status !== 'Retired' && a.due <= today).length} due for
              service · {data.assets.length} assets
            </h2>
            <p>
              Service costs in {month} ·{' '}
              {money(
                data.assets.flatMap((a) => a.services).reduce((sum, row) => sum + row.costPaise, 0),
              )}
            </p>
            <form onSubmit={submit}>
              <input type="hidden" name="action" value="asset" />
              <label>
                Equipment
                <input name="label" required minLength={2} maxLength={100} />
              </label>
              <label>
                Inventory tag
                <input name="tag" required maxLength={40} />
              </label>
              <label>
                Next service
                <input type="date" name="due" required />
              </label>
              <label>
                Status
                <select name="status">
                  {assetStates.map((state) => (
                    <option key={state}>{state}</option>
                  ))}
                </select>
              </label>
              <button className="button dark" disabled={busy}>
                Add equipment
              </button>
            </form>
          </section>
          {data.assets.map((a) => (
            <details className={s.card} key={a.id}>
              <summary>
                {a.tag} · {a.label} · {a.status}
                {a.status !== 'Retired' && ' · Service due ' + a.due}
              </summary>
              {a.services.map((item) => (
                <p key={item.id}>
                  {item.date} · {item.note} · {money(item.costPaise)}
                </p>
              ))}
              <form onSubmit={submit}>
                <input type="hidden" name="action" value="service" />
                <input type="hidden" name="assetId" value={a.id} />
                <label>
                  Service date
                  <input name="date" type="date" max={today} required defaultValue={today} />
                </label>
                <label>
                  Work or issue
                  <input name="note" required minLength={2} maxLength={500} />
                </label>
                <label>
                  Cost (₹)
                  <input
                    name="costPaise"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue="0"
                    required
                  />
                </label>
                <label>
                  Next service
                  <input name="due" type="date" required />
                </label>
                <label>
                  Status
                  <select name="status" defaultValue={a.status}>
                    {assetStates.map((state) => (
                      <option key={state}>{state}</option>
                    ))}
                  </select>
                </label>
                <button className="button dark" disabled={busy}>
                  Record service
                </button>
              </form>
            </details>
          ))}
        </>
      )}
    </div>
  );
}
