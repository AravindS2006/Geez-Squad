'use client';
/**
 * Coach view of a live session: the sets the counting assistant saved for one trainee, and a
 * stepper to fix any miscount. A fix is an append-only correction (the assistant's original
 * count, the coach and the reason stay on record); reports and history use the fixed number.
 * The trainee never sees the assistant; they see the corrected totals in their report.
 */
import { useCallback, useEffect, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { fetchJson } from '@/lib/client';
import { exerciseDefinition, type ExerciseDefinition } from '@/lib/exercise-library';
import s from './count-corrections.module.css';

export type CountedSet = {
  id: string;
  exercise: string;
  setNumber: number;
  target: number;
  reps: number;
  holdMs: number;
  activeMs: number;
  seconds: boolean;
  source: 'automatic' | 'manual' | 'timer';
  correction: { reps: number; holdMs: number } | null;
};

/** The count a set stands at now: the latest correction, else what was measured. */
export const effectiveCount = (set: CountedSet) =>
  set.seconds
    ? Math.round((set.correction?.holdMs ?? set.holdMs) / 1000)
    : (set.correction?.reps ?? set.reps);
/** The largest count the server accepts for the set's observed time (see maxPlausibleReps). */
export const countLimit = (set: CountedSet) =>
  set.seconds ? Math.floor(set.activeMs / 1000) : Math.max(1, Math.ceil(set.activeMs / 350));

const POLL_MS = 8000;

export function CountCorrections({
  classId,
  userId,
  name,
  customExercises,
}: {
  classId: string;
  userId: string;
  name: string;
  customExercises?: ExerciseDefinition[];
}) {
  const [sets, setSets] = useState<CountedSet[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    try {
      const data = await fetchJson<{ sets: CountedSet[] }>(
        `/api/workout-sets/corrections?classId=${encodeURIComponent(classId)}&userId=${encodeURIComponent(userId)}`,
      );
      setSets(data.sets);
    } catch {
      setSets((current) => current ?? []);
    }
  }, [classId, userId]);
  // The parent keys this panel by trainee, so switching trainees starts from a clean state.
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const every = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [load]);

  async function save(set: CountedSet) {
    const value = drafts[set.id];
    if (value === undefined) return;
    setSaving(set.id);
    setMessage('');
    try {
      await fetchJson('/api/workout-sets/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: crypto.randomUUID(),
          setId: set.id,
          reps: set.seconds ? 0 : value,
          holdMs: set.seconds ? value * 1000 : 0,
          reason: 'Coach recount during the live session',
        }),
      });
      setDrafts(({ [set.id]: _saved, ...rest }) => rest);
      setMessage(`Set ${set.setNumber} now counts ${value}${set.seconds ? ' s' : ''}.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The count could not be saved.');
    } finally {
      setSaving('');
    }
  }

  return (
    <section className={s.counts} aria-label={`Counts for ${name}`}>
      <div className={s.head}>
        <strong>Counts</strong>
        <span>Assistant counts {name}’s sets. Fix any that are wrong.</span>
      </div>
      {sets === null ? (
        <p className={s.empty}>Loading sets…</p>
      ) : sets.length === 0 ? (
        <p className={s.empty}>No finished sets yet. Each set appears here when it ends.</p>
      ) : (
        <ol className={s.list}>
          {sets.map((set) => {
            const current = effectiveCount(set);
            const value = drafts[set.id] ?? current;
            const limit = countLimit(set);
            const unit = set.seconds ? 's' : 'reps';
            const label = `${exerciseDefinition(set.exercise, customExercises).name} set ${set.setNumber}`;
            const change = (next: number) =>
              setDrafts((all) => ({ ...all, [set.id]: Math.max(0, Math.min(limit, next)) }));
            return (
              <li key={set.id} className={s.row}>
                <span className={s.what}>
                  <b>{label}</b>
                  <small>
                    {set.source === 'automatic' ? 'Assistant' : 'Logged'}{' '}
                    {set.seconds ? `${Math.round(set.holdMs / 1000)} s` : `${set.reps} reps`}
                    {set.correction ? ` · fixed to ${current} ${unit}` : ''}
                  </small>
                </span>
                <span className={s.stepper}>
                  <button
                    type="button"
                    aria-label={`One less for ${label}`}
                    disabled={value <= 0 || saving === set.id}
                    onClick={() => change(value - 1)}
                  >
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <output aria-live="polite" aria-label={`${label} count`}>
                    {value}
                  </output>
                  <button
                    type="button"
                    aria-label={`One more for ${label}`}
                    disabled={value >= limit || saving === set.id}
                    onClick={() => change(value + 1)}
                  >
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </span>
                {value !== current && (
                  <button
                    type="button"
                    className={s.save}
                    disabled={saving === set.id}
                    onClick={() => void save(set)}
                  >
                    <Check size={15} aria-hidden="true" />
                    {saving === set.id ? 'Saving…' : 'Save'}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <p className={s.status} role="status">
        {message}
      </p>
    </section>
  );
}
