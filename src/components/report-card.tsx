'use client';
/** Shared building blocks for the session and weekly report views. */
import { useState } from 'react';
import { Copy, Dumbbell, Mail, MessageCircle, Printer, Send } from 'lucide-react';
import { ISSUE_LABEL, type CorrectivePlan, type Weakness } from '@/lib/corrective-plan';
import type { ExerciseSummary } from '@/lib/session-report';
import { exerciseDefinition, type ExerciseDefinition } from '@/lib/exercise-library';
import s from './reports.module.css';

export function ScoreRing({ value, label }: { value: number; label: string }) {
  const r = 52;
  const circumference = 2 * Math.PI * r;
  return (
    <div className={s.ring} role="img" aria-label={`Overall score ${value} out of 100, ${label}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r={r} className={s.ringTrack} />
        <circle
          cx="60"
          cy="60"
          r={r}
          className={s.ringValue}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - Math.max(0, Math.min(100, value)) / 100)}
        />
      </svg>
      <div className={s.ringLabel} aria-hidden="true">
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function Stat({
  value,
  label,
  delta,
}: {
  value: string;
  label: string;
  delta?: { text: string; down: boolean } | null;
}) {
  return (
    <div className={s.stat}>
      <strong>{value}</strong>
      <span>{label}</span>
      {delta && <small data-down={delta.down}>{delta.text}</small>}
    </div>
  );
}

function Bar({ label, value }: { label: string; value: number | null }) {
  if (value === null) return null;
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={s.bar}>
      <span>{label}</span>
      <span className={s.barTrack}>
        <span style={{ width: `${pct}%` }} data-low={pct < 70} />
      </span>
      <b>{pct}%</b>
    </div>
  );
}

export function ExerciseBreakdown({ exercises }: { exercises: ExerciseSummary[] }) {
  if (!exercises.length) return <p className={s.empty}>No saved sets yet.</p>;
  return (
    <div className={s.exercises}>
      {exercises.map((e) => (
        <div className={s.exercise} key={e.exercise}>
          <div>
            <strong>{e.name}</strong>
            <small>
              {e.completedSets}/{e.sets} sets · {e.amount}
              {e.unit === 'seconds' ? 's' : ' reps'} of {e.target}
              {e.unit === 'seconds' ? 's' : ''}
              {e.loadKg ? ` · ${e.loadKg} kg` : ''}
            </small>
          </div>
          <div className={s.bars}>
            <Bar label="Completed" value={e.completion * 100} />
            <Bar label="Form" value={e.formScore} />
            <Bar label="Range" value={e.rangeShare === null ? null : e.rangeShare * 100} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Highlights({
  strengths,
  strengthsTitle = 'What went great',
  weaknesses,
}: {
  strengths: string[];
  strengthsTitle?: string;
  weaknesses: Weakness[];
}) {
  return (
    <div className={s.columns}>
      <section className={s.section}>
        <h3>{strengthsTitle}</h3>
        {strengths.length ? (
          <ul className={s.list}>
            {strengths.map((item) => (
              <li key={item} className={s.good}>
                {item}
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.fine}>Keep training. Highlights appear as sets are saved.</p>
        )}
      </section>
      <section className={s.section}>
        <h3>Weak spots to fix</h3>
        {weaknesses.length ? (
          <ul className={s.list}>
            {weaknesses.map((w) => (
              <li key={`${w.exercise}-${w.issue}`} className={s.weak} data-severity={w.severity}>
                <strong>
                  {w.name} · {ISSUE_LABEL[w.issue]}
                </strong>
                <span>{w.detail}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.fine}>No weak spots stood out. Brilliant work.</p>
        )}
      </section>
    </div>
  );
}

export function CorrectivePlanCard({
  plan,
  custom = [],
  onPractice,
  actions,
}: {
  plan: CorrectivePlan;
  custom?: ExerciseDefinition[];
  onPractice?: (exercise: string) => void;
  actions?: React.ReactNode;
}) {
  return (
    <section className={s.plan} aria-label={plan.title}>
      <h3>
        <Dumbbell size={18} aria-hidden="true" /> {plan.title}
      </h3>
      <p>{plan.summary}</p>
      <ol className={s.planList}>
        {plan.blocks.map((b) => {
          const def = exerciseDefinition(b.exercise, custom);
          return (
            <li key={b.id}>
              <span>{def.name}</span>
              <span>
                <b>
                  {b.sets} × {def.targetUnit === 'seconds' ? `${b.reps}s` : `${b.reps} reps`}
                </b>
                {onPractice && (
                  <button
                    type="button"
                    className="button lime small"
                    onClick={() => onPractice(b.exercise)}
                    aria-label={`Practice ${def.name}`}
                  >
                    Practice
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {actions && <div className={s.planActions}>{actions}</div>}
    </section>
  );
}

/** wa.me needs digits with a country code; ten-digit numbers are treated as Indian. */
export function whatsappNumber(phone: string | null | undefined) {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : '';
}

export function ShareBar({
  text,
  phone,
  emailEnabled,
  onEmail,
  emailLabel = 'Email to trainee',
  allowNote = true,
}: {
  text: string;
  phone?: string | null;
  emailEnabled: boolean;
  onEmail?: (note: string) => Promise<void>;
  emailLabel?: string;
  allowNote?: boolean;
}) {
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);
  const number = whatsappNumber(phone);
  const fullText = note.trim() ? `${note.trim()}\n\n${text}` : text;
  return (
    <div className={s.share}>
      {onEmail && allowNote && (
        <label style={{ width: '100%' }}>
          Personal note (optional)
          <textarea
            className={s.note}
            maxLength={600}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Great session today! Focus on depth this week."
          />
        </label>
      )}
      {onEmail && (
        <button
          type="button"
          className="button dark"
          disabled={!emailEnabled || sending}
          title={emailEnabled ? undefined : 'Email delivery is not configured'}
          onClick={async () => {
            setSending(true);
            setStatus('');
            try {
              await onEmail(note.trim());
              setStatus('Report emailed.');
            } catch (error) {
              setStatus(error instanceof Error ? error.message : 'Email failed. Please retry.');
            } finally {
              setSending(false);
            }
          }}
        >
          {sending ? <Send size={16} /> : <Mail size={16} />} {sending ? 'Sending…' : emailLabel}
        </button>
      )}
      <a
        className="button outline"
        href={`https://wa.me/${number}?text=${encodeURIComponent(fullText)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        <MessageCircle size={16} /> {number ? 'Send on WhatsApp' : 'Share on WhatsApp'}
      </a>
      <button
        type="button"
        className="button outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(fullText);
            setStatus('Summary copied.');
          } catch {
            setStatus('Copy is unavailable in this browser.');
          }
        }}
      >
        <Copy size={16} /> Copy summary
      </button>
      <button type="button" className="button outline" onClick={() => window.print()}>
        <Printer size={16} /> Print or save PDF
      </button>
      <p className={s.fine} role="status" aria-live="polite" style={{ width: '100%' }}>
        {status}
        {!emailEnabled && onEmail ? ' Email delivery is not configured; use WhatsApp.' : ''}
      </p>
    </div>
  );
}
