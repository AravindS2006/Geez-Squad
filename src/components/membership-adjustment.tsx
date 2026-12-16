'use client';
import { useState } from 'react';
import {
  addDays,
  adjustment,
  money,
  operationsSchema,
  type MemberTerm,
  type OperationsData,
  type TermAdjustment,
} from '@/lib/studio-operations';
import s from './membership-adjustment.module.css';

const kinds = ['freeze', 'transfer', 'upgrade', 'end'] as const;
export function MembershipAdjustment({
  term,
  data,
  today,
  busy,
  save,
}: {
  term: MemberTerm;
  data: OperationsData;
  today: string;
  busy: boolean;
  save: (command: TermAdjustment) => Promise<boolean | undefined>;
}) {
  const tomorrow = addDays(today, 1);
  const [kind, setKind] = useState<TermAdjustment['change']['kind']>('freeze');
  const [effectiveOn, setDate] = useState(tomorrow);
  const [days, setDays] = useState('7');
  const [memberId, setMember] = useState('');
  const [offerId, setOffer] = useState('');
  const [charge, setCharge] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const change =
    kind === 'freeze'
      ? { kind, days: Number(days) }
      : kind === 'transfer'
        ? { kind, memberId }
        : kind === 'upgrade'
          ? { kind, offerId, feePaise: charge ? Math.round(Number(charge) * 100) : NaN }
          : { kind };
  const parsed = operationsSchema.safeParse({
    action: 'adjustTerm',
    id: term.id,
    expectedEnd: term.endsOn,
    effectiveOn,
    change,
  });
  const command = parsed.success && parsed.data.action === 'adjustTerm' ? parsed.data : null;
  let preview = '';
  let problem = '';
  if (command) {
    try {
      const { endsOn, next } = adjustment(
        term,
        command,
        data.members,
        data.offers,
        data.terms,
        today,
      );
      preview = 'Current access ends on ' + endsOn + '. ';
      if (next)
        preview +=
          data.members.find((m) => m.id === next.memberId)?.name +
          ' · ' +
          next.planName +
          ' · ' +
          next.startsOn +
          ' to ' +
          next.endsOn +
          '. Additional fee ' +
          money(next.feePaise) +
          '.';
    } catch (error) {
      problem = error instanceof Error ? error.message : 'Check the dates.';
    }
  }
  return (
    <details className={s.box}>
      <summary>Change membership</summary>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (command && confirmed && !problem) await save(command);
        }}
        onChange={(event) => {
          if (!(event.target instanceof HTMLInputElement && event.target.type === 'checkbox'))
            setConfirmed(false);
        }}
      >
        <div className={s.fields}>
          <label>
            Change
            <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
              {kinds.map((k) => (
                <option value={k} key={k}>
                  {
                    {
                      freeze: 'Freeze',
                      transfer: 'Transfer days',
                      upgrade: 'Upgrade plan',
                      end: 'End early',
                    }[k]
                  }
                </option>
              ))}
            </select>
          </label>
          <label>
            Effective date (Chennai)
            <input
              type="date"
              required
              min={tomorrow}
              max={term.endsOn}
              value={effectiveOn}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {kind === 'freeze' && (
            <label>
              Days to freeze
              <input
                type="number"
                min={1}
                max={365}
                required
                value={days}
                onChange={(event) => setDays(event.target.value)}
              />
            </label>
          )}
          {kind === 'transfer' && (
            <label>
              Receive unused days
              <select value={memberId} required onChange={(event) => setMember(event.target.value)}>
                <option value="">Select a member</option>
                {data.members
                  .filter((m) => m.status === 'active' && m.id !== term.memberId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.phone || m.email || m.id.slice(-6)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {kind === 'upgrade' && (
            <>
              <label>
                Replacement plan
                <select value={offerId} required onChange={(event) => setOffer(event.target.value)}>
                  <option value="">Choose a plan</option>
                  {data.offers
                    .filter((o) => o.active && o.id !== term.offerId)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Extra fee for remaining days (₹)
                <input
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  required
                  value={charge}
                  onChange={(event) => setCharge(event.target.value)}
                />
              </label>
            </>
          )}
        </div>
        <p role="status">{problem || preview || 'Complete the fields to preview the change.'}</p>
        <p>
          Existing payments and balances stay on the original membership. No refund is issued.
          Bookings outside the new dates will be released.
        </p>
        <label className={s.confirm}>
          <input
            type="checkbox"
            required
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          I’ve reviewed the dates and charges.
        </label>
        <button
          type="submit"
          className="button dark"
          disabled={busy || !preview || !!problem || !confirmed}
        >
          Apply change
        </button>
      </form>
    </details>
  );
}
