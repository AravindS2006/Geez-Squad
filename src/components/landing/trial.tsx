'use client';
import { useState, type ReactNode, type FormEvent } from 'react';
import { ThemeToggle } from './moment';
import { ArrowUpRight, CheckCircle2, Menu, Dumbbell, Video } from 'lucide-react';
import { Modal } from '@/components/ui';
import { fetchJson } from '@/lib/client';
import { DIAL_CODES } from '@/lib/assistant-flow';
import { goals, trialPhone } from '@/lib/trial';
import { whatsappLink } from '@/lib/contact';
import s from './campaign.module.css';

export function TrialButton({
  children,
  compact = false,
}: {
  children: ReactNode;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={compact ? s.compact : s.action}
        onClick={() => setOpen(true)}
      >
        {children}
        <ArrowUpRight size={compact ? 16 : 21} aria-hidden />
      </button>
      {open && <TrialDialog close={() => setOpen(false)} />}
    </>
  );
}

function TrialDialog({ close }: { close: () => void }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const name = value('name'),
      code = value('code'),
      phone = value('phone');
    if (name.length < 2 || !/\p{L}/u.test(name)) return setError('Please enter your name.');
    if (!trialPhone(code, phone))
      return setError(
        code === '+91'
          ? 'Enter a valid 10-digit Indian mobile number starting with 6–9.'
          : 'Check your number and country code.',
      );
    setBusy(true);
    setError('');
    try {
      await fetchJson('/api/trials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          code,
          place: value('place'),
          goal: value('goal'),
          consent: form.has('consent'),
        }),
      });
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      className={s.dialog}
      title={sent ? 'Request received' : 'Request a free trial'}
      onClose={close}
    >
      {sent ? (
        <div className={s.form} role="status">
          <CheckCircle2 size={40} />
          <p>
            Thanks for reaching out. A Geez Squad coach will contact you to agree on a time for your
            first session.
          </p>
          <button className={s.action} onClick={close}>
            Done
          </button>
        </div>
      ) : (
        <form className={s.form} onSubmit={submit}>
          <p>Choose how you’d like to train. A coach will call to arrange a time.</p>
          <label>
            Your name
            <input
              name="name"
              autoComplete="name"
              placeholder="Full name"
              required
              minLength={2}
              maxLength={100}
            />
          </label>
          <div className={s.phone}>
            <label>
              Dial code
              <select name="code" defaultValue="+91" autoComplete="tel-country-code">
                {DIAL_CODES.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Mobile number
              <input
                name="phone"
                type="tel"
                autoComplete="tel-national"
                placeholder="Phone number"
                required
                maxLength={24}
              />
            </label>
          </div>
          <fieldset>
            <legend>Where would you like to train?</legend>
            {['Chennai studio', 'Live online'].map((place, i) => (
              <label key={place}>
                <input name="place" type="radio" value={place} defaultChecked={!i} />
                {i === 0 ? <Dumbbell size={18} aria-hidden /> : <Video size={18} aria-hidden />}
                {place}
              </label>
            ))}
          </fieldset>
          <label>
            Training goal
            <select name="goal" defaultValue="Help me decide">
              {goals.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className={s.consent}>
            <input type="checkbox" name="consent" required />
            <span>
              Geez Squad can use my details to contact me about this trial.{' '}
              <a href="/privacy" target="_blank" rel="noopener">
                How we use your details
              </a>
            </span>
          </label>
          {error && (
            <p role="alert">
              {error}{' '}
              <a href={whatsappLink('Hi Geez Squad! I would like a free trial.')}>
                Contact us on WhatsApp
              </a>
            </p>
          )}
          <button className={s.action} disabled={busy}>
            {busy ? 'Sending…' : 'Send trial request'}
            <ArrowUpRight size={18} />
          </button>
        </form>
      )}
    </Modal>
  );
}

export function MobileMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.mobile}>
      <button aria-label="Menu" aria-expanded={open} onClick={() => setOpen(true)}>
        <Menu />
      </button>
      {open && (
        <Modal className={s.dialog} title="Explore Geez Squad" onClose={() => setOpen(false)}>
          <nav
            className={s.links}
            onClick={(e) => {
              if (e.target instanceof HTMLAnchorElement) setOpen(false);
            }}
          >
            {children}
            <a href="/login">Member login</a>
          </nav>
          <div className={s.menuTheme}>
            Page theme <ThemeToggle />
          </div>
        </Modal>
      )}
    </div>
  );
}
