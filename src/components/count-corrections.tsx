'use client';
/**
 * Coach view of a live session: the trainee's session totals, then each set the counting
 * assistant saved with a number the coach can type or step to fix a miscount. A fix is an
 * append-only correction (the assistant's original count, the coach and the reason stay on
 * record); reports and history use the fixed number. The trainee never sees the assistant;
 * they see the corrected totals in their report.
 */
import { useCallback, useEffect, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { fetchJson } from '@/lib/client';
import { exerciseDefinition, type ExerciseDefinition } from '@/lib/exercise-library';
import {
  clampCount,
  countLimit,
  countTotals,
  effectiveCount,
  type CountedSet,
} from '@/lib/count-totals';
import s from './count-corrections.module.css';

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
  // What the coach has typed per set, kept as text so the field can be cleared while typing.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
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

  const discard = (id: string) => setDrafts(({ [id]: _dropped, ...rest }) => rest);

  async function save(set: CountedSet, value: number) {
    if (saving) return;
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
      discard(set.id);
      setMessage(`Set ${set.setNumber} now counts ${value}${set.seconds ? ' s' : ' reps'}.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The count could not be saved.');
    } finally {
      setSaving('');
    }
  }

  const totals = sets ? countTotals(sets) : null;
  return (
    <section className={s.counts} aria-label={`Counts for ${name}`}>
      <div className={s.head}>
        <strong>Session totals</strong>
        {totals && totals.corrected > 0 && (
          <span>
            {totals.corrected} {totals.corrected === 1 ? 'set' : 'sets'} fixed by you
          </span>
        )}
      </div>
      <dl className={s.totals}>
        <div>
          <dt>Sets</dt>
          <dd>{totals ? totals.sets : '—'}</dd>
        </div>
        <div>
          <dt>Reps</dt>
          <dd>{totals ? totals.reps : '—'}</dd>
        </div>
        {totals && totals.holdSets > 0 && (
          <div>
            <dt>Hold</dt>
            <dd>{totals.holdSeconds} s</dd>
          </div>
        )}
      </dl>
      {sets === null ? (
        <p className={s.empty}>Loading sets…</p>
      ) : sets.length === 0 ? (
        <p className={s.empty}>
          No finished sets yet. Each set appears here when it ends, ready to fix.
        </p>
      ) : (
        <>
          <p className={s.hint}>Wrong count? Type the right number, then press Save.</p>
          <ol className={s.list}>
            {sets.map((set) => {
              const current = effectiveCount(set);
              const limit = countLimit(set);
              const draft = drafts[set.id];
              const value = draft === undefined || draft === '' ? current : Number(draft);
              const dirty = draft !== undefined && draft !== '' && value !== current;
              const busy = saving === set.id;
              const unit = set.seconds ? 's' : 'reps';
              const label = `${exerciseDefinition(set.exercise, customExercises).name} set ${set.setNumber}`;
              const change = (next: number) =>
                setDrafts((all) => ({ ...all, [set.id]: String(clampCount(set, next)) }));
              const original = set.seconds ? Math.round(set.holdMs / 1000) : set.reps;
              return (
                <li key={set.id} className={s.row} data-dirty={dirty || undefined}>
                  <form
                    className={s.rowForm}
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (dirty) void save(set, value);
                    }}
                  >
                    <span className={s.what}>
                      <b>{label}</b>
                      <small>
                        {set.correction
                          ? `${set.source === 'automatic' ? 'Assistant' : 'Logged'} ${original} → fixed`
                          : set.source === 'automatic'
                            ? 'Assistant count'
                            : 'Logged count'}
                        {set.target > 0 ? ` · target ${set.target}${set.seconds ? ' s' : ''}` : ''}
                      </small>
                    </span>
                    <span className={s.stepper}>
                      <button
                        type="button"
                        aria-label={`One less for ${label}`}
                        disabled={value <= 0 || busy}
                        onClick={() => change(value - 1)}
                      >
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <label className={s.field}>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={limit}
                          step={1}
                          aria-label={`${label} count in ${unit}`}
                          value={draft ?? String(current)}
                          disabled={busy}
                          onFocus={(event) => event.currentTarget.select()}
                          onChange={(event) =>
                            event.target.value === ''
                              ? setDrafts((all) => ({ ...all, [set.id]: '' }))
                              : change(Number(event.target.value))
                          }
                          onBlur={() => {
                            if (draft === '' || (draft !== undefined && !dirty)) discard(set.id);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') discard(set.id);
                          }}
                        />
                        <span aria-hidden="true">{unit}</span>
                      </label>
                      <button
                        type="button"
                        aria-label={`One more for ${label}`}
                        disabled={value >= limit || busy}
                        onClick={() => change(value + 1)}
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </span>
                    {dirty && (
                      <span className={s.actions}>
                        <button
                          type="button"
                          className={s.cancel}
                          disabled={busy}
                          onClick={() => discard(set.id)}
                        >
                          Cancel
                        </button>
                        <button type="submit" className={s.save} disabled={busy}>
                          <Check size={15} aria-hidden="true" />
                          {busy ? 'Saving…' : `Save ${value} ${unit}`}
                        </button>
                      </span>
                    )}
                    {dirty && value === limit && (
                      <small className={s.limit}>
                        {limit} {unit} is the most this set’s time allows.
                      </small>
                    )}
                  </form>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <p className={s.status} role="status">
        {message}
      </p>
    </section>
  );
}
