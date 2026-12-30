'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { MessageCircle } from 'lucide-react';
import type { WhatsAppConsentStatus } from '@/lib/whatsapp';
import s from './whatsapp-preferences.module.css';

type ApiResult = {
  ok?: boolean;
  error?: string;
  consent?: WhatsAppConsentStatus['consent'];
};

function formatExpiry(iso: string | null) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function formatVerifiedDate(iso: string | null) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Opt-in WhatsApp live-session reminder settings for the signed-in user.
 * Verification uses a 6-digit one-time code sent via the configured Meta WhatsApp
 * Business Cloud API template. Defaults to disabled when server delivery is off.
 */
export function WhatsAppPreferences() {
  const phoneInputId = useId();
  const codeInputId = useId();
  const headingId = useId();

  const [state, setState] = useState<WhatsAppConsentStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [changingNumber, setChangingNumber] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/whatsapp-consent', { cache: 'no-store' })
      .then(async (response) => {
        if (!active) return;
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as ApiResult | null;
          throw new Error(body?.error || 'Could not load WhatsApp reminder settings.');
        }
        const data = (await response.json()) as WhatsAppConsentStatus;
        if (active) setState(data);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Could not load WhatsApp reminder settings.',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submitAction(body: Record<string, string>) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/whatsapp-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = (await response.json().catch(() => null)) as ApiResult | null;
      if (!response.ok) {
        throw new Error(result?.error || 'Could not update WhatsApp reminder settings.');
      }
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update WhatsApp reminder settings.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestCode(event: FormEvent) {
    event.preventDefault();
    const result = await submitAction({ action: 'request_code', phone });
    if (!result) return;
    setPhone('');
    setCode('');
    setChangingNumber(false);
    setState((prev) => (prev ? { ...prev, consent: result.consent ?? null } : prev));
    setMessage('Verification code sent. Check your WhatsApp messages and enter the 6-digit code.');
  }

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    const result = await submitAction({ action: 'verify', code });
    if (!result) return;
    setCode('');
    setState((prev) => (prev ? { ...prev, consent: result.consent ?? null } : prev));
    setMessage('Your WhatsApp number is verified for live-session reminders.');
  }

  async function handleOptOut() {
    const confirmed =
      typeof window === 'undefined'
        ? true
        : window.confirm(
            'Turn off WhatsApp reminders and remove your saved phone number from Geez Squad?',
          );
    if (!confirmed) return;
    const result = await submitAction({ action: 'opt_out' });
    if (!result) return;
    setPhone('');
    setCode('');
    setChangingNumber(false);
    setState((prev) => (prev ? { ...prev, consent: null } : prev));
    setMessage('WhatsApp reminders are off and your number has been removed.');
  }

  const consent = state?.consent ?? null;
  const badgeLabel = !state
    ? 'Checking'
    : !state.available
      ? 'Disabled'
      : consent?.verified
        ? 'Verified'
        : consent?.pendingVerification
          ? 'Pending code'
          : 'Off';

  const badgeClass = consent?.verified
    ? `${s.badge} ${s.badgeVerified}`
    : consent?.pendingVerification
      ? `${s.badge} ${s.badgePending}`
      : s.badge;

  return (
    <section className={s.card} aria-labelledby={headingId}>
      <div className={s.heading}>
        <MessageCircle size={18} aria-hidden="true" />
        <strong id={headingId}>WhatsApp session reminders</strong>
        <span className={badgeClass}>{badgeLabel}</span>
      </div>

      {loading && <p className={s.copy}>Loading reminder settings…</p>}

      {!loading && state && !state.available && (
        <>
          <p className={s.copy}>
            WhatsApp reminders are disabled by default until the studio operator connects Meta
            WhatsApp Business Cloud API templates. Email reminders remain separate.
          </p>
          {consent && (
            <div className={s.form}>
              <div className={s.phoneRow}>
                <span>Saved number:</span>
                <strong>{consent.maskedPhone}</strong>
              </div>
              <div className={s.actions}>
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => void handleOptOut()}
                >
                  Remove saved number
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {!loading && state?.available && consent?.verified && !changingNumber && (
        <div className={s.form}>
          <div className={s.phoneRow}>
            <span>Verified number:</span>
            <strong>{consent.maskedPhone}</strong>
            {consent.verifiedAt && (
              <span className={s.hint}>· verified {formatVerifiedDate(consent.verifiedAt)}</span>
            )}
          </div>
          <p className={s.copy}>
            {state.remindersEnabled
              ? 'You will receive approved template reminders when booked, the day before, and about an hour before eligible live sessions. No marketing messages.'
              : 'Your number is verified, and automatic session reminders are currently paused by the operator.'}
          </p>
          <div className={s.actions}>
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => {
                setMessage('');
                setError('');
                setChangingNumber(true);
              }}
            >
              Change number
            </button>
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => void handleOptOut()}
            >
              Turn off &amp; delete number
            </button>
          </div>
        </div>
      )}

      {!loading && state?.available && consent?.pendingVerification && !changingNumber && (
        <form className={s.form} onSubmit={handleVerify}>
          <div className={s.phoneRow}>
            <span>Pending verification:</span>
            <strong>{consent.maskedPhone}</strong>
            {consent.expiresAt && (
              <span className={s.hint}>· expires around {formatExpiry(consent.expiresAt)}</span>
            )}
          </div>
          <fieldset className={s.form} disabled={busy}>
            <label className={s.field} htmlFor={codeInputId}>
              6-digit verification code
              <input
                id={codeInputId}
                className={s.input}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                placeholder="123456"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </label>
            <div className={s.actions}>
              <button type="submit" className="button dark">
                Verify number
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setCode('');
                  setMessage('');
                  setError('');
                  setChangingNumber(true);
                }}
              >
                Use another number
              </button>
              <button type="button" className="button" onClick={() => void handleOptOut()}>
                Cancel &amp; remove
              </button>
            </div>
          </fieldset>
        </form>
      )}

      {!loading &&
        state?.available &&
        (!consent || (!consent.verified && !consent.pendingVerification) || changingNumber) && (
          <form className={s.form} onSubmit={handleRequestCode}>
            <p className={s.copy}>
              Opt in to receive live-session reminders on WhatsApp (booking confirmation, day
              before, and about an hour before). We verify your number with a one-time code first.
              This does not subscribe you to marketing, and you can turn it off any time.
            </p>
            <fieldset className={s.form} disabled={busy}>
              <label className={s.field} htmlFor={phoneInputId}>
                WhatsApp number (with country code)
                <input
                  id={phoneInputId}
                  className={s.input}
                  type="tel"
                  autoComplete="tel"
                  required
                  placeholder="+919876543210"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
              </label>
              <p className={s.hint}>
                International format starting with + (for example +919876543210). We store only a
                hashed verification code while pending, and never show your full number publicly.
              </p>
              <div className={s.actions}>
                <button type="submit" className="button dark">
                  Send verification code
                </button>
                {changingNumber && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      setPhone('');
                      setError('');
                      setChangingNumber(false);
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </fieldset>
          </form>
        )}

      {message && (
        <p className={s.status} role="status" aria-live="polite">
          {message}
        </p>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
