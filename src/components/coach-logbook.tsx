'use client';
/**
 * Coach logbook: replaces the paper notebook coaches keep for online and studio clients.
 *
 * - LogSession: log what the trainee did, in the studio or online (video call, phone,
 *   WhatsApp), today or on a day in the last month. Write it like a notebook ("squat 3x12
 *   20kg, plank 3x45s, 90/90 switch 2x8 each side") and it becomes sets, or tap exercises in.
 *   The logbook remembers: "Repeat last session", the trainee's last sets beside every
 *   exercise and the next small step. Body weight and a live calorie estimate are included.
 * - MealLog: log what the trainee ate in plain words ("2 idli, sambar, filter coffee"); the
 *   food model turns it into calories and macros and the meal lands in the trainee's journal,
 *   marked as logged by the coach.
 */
import { useEffect, useMemo, useState } from 'react';
import { History, Minus, NotebookPen, Plus, Sparkles, Timer, Trash2, X } from 'lucide-react';
import { fetchJson } from '@/lib/client';
import { exercises as library } from '@/lib/catalog';
import {
  describeSets,
  lastTime,
  parseWorkoutNotes,
  progressionHint,
  sessionEnergy,
  type LoggedExercise,
} from '@/lib/coach-logbook';
import { describeFoods, type FoodParse } from '@/lib/food-model';
import type { Meal } from '@/lib/nutrition-foods';
import { FLOOR_FOCUS, floorTotals, studioDay, type LogbookMode } from '@/lib/studio-floor';
import { useToast } from './primitives/toast';
import { Modal } from './ui';
import { FoodWriter, type FoodMeal } from './food-writer';
import s from './studio-floor.module.css';
import l from './coach-logbook.module.css';

export type LogbookMember = { id: string; name: string; hasAccount: boolean };
type DetailSession = {
  id: string;
  date: string;
  focus: string;
  exercises: LoggedExercise[];
  mode?: string;
  bodyweightKg?: number | null;
};
type DetailMeal = {
  id: string;
  date: string;
  meal: string;
  description: string;
  calories: number | null;
  protein: number | null;
  byCoach: boolean;
};
export type LogbookDetail = {
  sessions: DetailSession[];
  bodyweightKg: number | null;
  nutrition: {
    shared: boolean;
    target: { calories: number | null; protein: number | null } | null;
    entries: DetailMeal[];
  } | null;
};

const ENERGY = ['😮‍💨', '😐', '🙂', '💪', '🔥'];
const MODES: { id: LogbookMode; label: string }[] = [
  { id: 'online', label: 'Online' },
  { id: 'studio', label: 'In studio' },
];
const QUICK_EXERCISE_IDS = [
  'catcow',
  'hip9090',
  'squat',
  'gobletsquat',
  'pushup',
  'lunge',
  'row',
  'plank',
] as const;
const QUICK_EXERCISES = QUICK_EXERCISE_IDS.flatMap((exerciseId) => {
  const match = library.find((item) => item.id === exerciseId);
  return match ? [{ id: match.id, name: match.name }] : [];
});
const sessionId = () => `floor-${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
const timedExercise = (id: string) =>
  library.find((item) => item.id === id)?.targetUnit === 'seconds';

/** The member's logbook memory: past sessions, last body weight and visible food. */
export function useLogbookDetail(memberId: string, demo: boolean) {
  const [detail, setDetail] = useState<LogbookDetail | null>(
    demo ? { sessions: [], bodyweightKg: null, nutrition: null } : null,
  );
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    fetchJson<LogbookDetail>(`/api/studio-floor?memberId=${encodeURIComponent(memberId)}`, {
      signal: controller.signal,
    })
      .then((data) => {
        setDetail(data);
        setError('');
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'The logbook could not be loaded.');
      });
    return () => controller.abort();
  }, [memberId, demo, version]);
  return { detail, error, reload: () => setVersion((value) => value + 1) };
}

export function Stepper({
  label,
  value,
  step,
  min = 0,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  min?: number;
  max: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className={s.stepper} role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Less ${label.toLowerCase()}`}
        onClick={() => onChange(Math.max(min, Math.round((value - step) * 10) / 10))}
      >
        <Minus size={16} aria-hidden="true" />
      </button>
      <input
        className={s.stepperInput}
        inputMode="decimal"
        aria-label={label}
        value={value}
        onChange={(event) => {
          const next = Number(event.target.value.replace(',', '.'));
          if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
        }}
      />
      {suffix && <span>{suffix}</span>}
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        onClick={() => onChange(Math.min(max, Math.round((value + step) * 10) / 10))}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function daysBefore(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function LogSession({
  member,
  demo,
  onClose,
  onSaved,
}: {
  member: LogbookMember;
  demo: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { detail } = useLogbookDetail(member.id, demo);
  const [id] = useState(sessionId);
  const [openedAt] = useState(() => new Date());
  const today = studioDay(openedAt);
  const [now, setNow] = useState(() => Date.now());
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<LogbookMode>('online');
  const [focus, setFocus] = useState('Mobility');
  const [items, setItems] = useState<LoggedExercise[]>([]);
  const [notes, setNotes] = useState('');
  const [skipped, setSkipped] = useState<string[]>([]);
  const [pick, setPick] = useState('');
  const [minutes, setMinutes] = useState<number | null>(null);
  const [weight, setWeight] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [rest, setRest] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (rest === null) return;
    const timer = setTimeout(() => {
      if (rest <= 1) {
        navigator.vibrate?.([200, 100, 200]);
        setRest(null);
      } else setRest(rest - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [rest]);
  const history = useMemo(() => detail?.sessions ?? [], [detail]);
  const last = history[0];
  const elapsed = Math.floor((now - openedAt.getTime()) / 1000);
  // The clock runs while logging live; a session logged afterwards takes the typed length.
  const sessionMinutes = minutes ?? Math.max(1, Math.round(elapsed / 60));
  const bodyweight = weight ?? detail?.bodyweightKg ?? null;
  const totals = floorTotals(items);
  const burn = sessionEnergy({ exercises: items, minutes: sessionMinutes, weightKg: bodyweight });
  const add = (exercise: string, name: string) =>
    setItems((current) => [
      ...current,
      {
        exercise,
        name,
        sets: [
          timedExercise(exercise)
            ? { reps: 0, loadKg: null, seconds: 30 }
            : { reps: 10, loadKg: null, seconds: null },
        ],
      },
    ]);
  const update = (index: number, next: LoggedExercise) =>
    setItems((current) => current.map((item, i) => (i === index ? next : item)));
  function readNotes() {
    const parsed = parseWorkoutNotes(notes);
    setItems((current) => [...current, ...parsed.exercises].slice(0, 20));
    setSkipped(parsed.skipped);
    if (parsed.exercises.length) setNotes('');
  }
  async function save() {
    setBusy(true);
    setError('');
    try {
      const endedAt =
        date === today && minutes === null
          ? new Date()
          : new Date(Date.parse(`${date}T12:00:00+05:30`) + sessionMinutes * 60000);
      const startedAt = new Date(endedAt.getTime() - sessionMinutes * 60000);
      if (!demo)
        await fetchJson('/api/studio-floor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'session',
            id,
            memberId: member.id,
            date,
            startedAt: startedAt.toISOString(),
            endedAt: endedAt.toISOString(),
            focus,
            exercises: items,
            energy,
            note,
            mode,
            bodyweightKg: bodyweight,
          }),
        });
      toast.show(
        demo
          ? 'Sample studio: the session is not saved.'
          : `Logged · ${totals.sets} sets · ~${burn.kcal} kcal`,
        'success',
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The session could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }
  const moreParts: string[] = [];
  if (weight !== null) moreParts.push(`${weight} kg`);
  else if (detail?.bodyweightKg) moreParts.push(`${detail.bodyweightKg} kg`);
  if (minutes !== null) moreParts.push(`${minutes} min`);
  if (energy !== null) moreParts.push(`Energy ${energy}/5`);
  if (note.trim()) moreParts.push('Note');
  return (
    <Modal
      title={`Log session · ${member.name}`}
      onClose={onClose}
      wide
      className={`${s.logModal} ${l.dialog}`}
    >
      <div className={`${s.modalBody} ${l.body}`}>
        <div className={s.session}>
          <div className={s.sessionBar}>
            <div className={s.chips} role="group" aria-label="Where">
              {MODES.map((value) => (
                <button
                  key={value.id}
                  type="button"
                  aria-pressed={mode === value.id}
                  onClick={() => setMode(value.id)}
                >
                  {value.label}
                </button>
              ))}
            </div>
            <label className={l.inline}>
              Day
              <input
                type="date"
                value={date}
                min={daysBefore(today, 30)}
                max={today}
                onChange={(event) => event.target.value && setDate(event.target.value)}
              />
            </label>
            <span className={s.clock} aria-label="Session time">
              <Timer size={16} aria-hidden="true" />
              {minutes === null
                ? `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`
                : `${minutes} min`}
            </span>
          </div>
          <div className={s.chips} role="group" aria-label="Session focus">
            {FLOOR_FOCUS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={focus === value}
                onClick={() => setFocus(value)}
              >
                {value}
              </button>
            ))}
          </div>

          <section className={l.quickSection} aria-label="Quick add">
            <div className={l.quickHead}>
              <span>Quick add</span>
              {last && (
                <button
                  type="button"
                  className="button outline"
                  disabled={items.length > 0}
                  onClick={() => {
                    setItems(last.exercises.map((item) => structuredClone(item)));
                    if (last.mode === 'online' || last.mode === 'studio') setMode(last.mode);
                    if (last.focus) setFocus(last.focus);
                  }}
                >
                  <History size={16} aria-hidden="true" /> Repeat {last.date}
                </button>
              )}
            </div>
            <div className={l.quickChips}>
              {QUICK_EXERCISES.map((exercise) => (
                <button
                  key={exercise.id}
                  type="button"
                  disabled={items.length >= 20}
                  onClick={() => add(exercise.id, exercise.name)}
                >
                  <Plus size={14} aria-hidden="true" /> {exercise.name}
                </button>
              ))}
            </div>
            <div className={s.addRow}>
              <label className={s.visuallyHidden} htmlFor={`${id}-pick`}>
                Add an exercise from the library
              </label>
              <select
                id={`${id}-pick`}
                value={pick}
                disabled={items.length >= 20}
                onChange={(event) => {
                  const exercise = library.find((value) => value.id === event.target.value);
                  if (exercise) add(exercise.id, exercise.name);
                  setPick('');
                }}
              >
                <option value="">More exercises from the library…</option>
                {[...new Set(library.map((value) => value.group))].map((group) => (
                  <optgroup key={group} label={group}>
                    {library
                      .filter((value) => value.group === group)
                      .map((value) => (
                        <option key={value.id} value={value.id}>
                          {value.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </section>

          <section className={l.notebook}>
            <label htmlFor={`${id}-notes`}>
              <NotebookPen size={16} aria-hidden="true" /> Or write it like your notebook
            </label>
            <textarea
              id={`${id}-notes`}
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={'squat 3x12 20kg, plank 3x45s\n90/90 switch 2x8 each side'}
            />
            <div className={l.notebookActions}>
              <button
                type="button"
                className="button dark"
                disabled={!notes.trim() || items.length >= 20}
                onClick={readNotes}
              >
                <Sparkles size={16} aria-hidden="true" /> Turn into sets
              </button>
            </div>
            {skipped.length > 0 && (
              <p className={l.skipped} role="status">
                Not read (add these by hand): {skipped.join(' · ')}
              </p>
            )}
          </section>

          {items.length === 0 && (
            <p className={s.hint}>
              {last
                ? `Last session ${last.date}: ${last.exercises.length} exercises. Tap Repeat, quick-add a drill, or paste notes.`
                : 'Tap a quick-add drill, pick from the library, or write shorthand above.'}
            </p>
          )}
          <ol className={s.exercises}>
            {items.map((item, index) => {
              const previous = lastTime(history, item.exercise);
              const hint = previous ? progressionHint(previous.exercise) : null;
              const timed = item.sets.some((set) => set.seconds !== null);
              return (
                <li key={`${item.exercise}-${index}`} className={s.exercise}>
                  <header className={l.exerciseHead}>
                    <strong>{item.name}</strong>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </header>
                  {previous && hint && (
                    <p className={l.memory}>
                      <span>
                        Last time ({previous.date}): <b>{describeSets(previous.exercise)}</b>
                      </span>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => update(index, { ...hint.next, name: item.name })}
                      >
                        {hint.text}
                      </button>
                    </p>
                  )}
                  {item.sets.map((set, setIndex) => (
                    <div className={s.setRow} key={setIndex}>
                      <span className={s.setNumber}>Set {setIndex + 1}</span>
                      {timed ? (
                        <Stepper
                          label="Seconds"
                          value={set.seconds ?? 0}
                          step={5}
                          max={3600}
                          suffix="s"
                          onChange={(seconds) =>
                            update(index, {
                              ...item,
                              sets: item.sets.map((value, i) =>
                                i === setIndex ? { ...value, seconds, reps: 0 } : value,
                              ),
                            })
                          }
                        />
                      ) : (
                        <Stepper
                          label="Reps"
                          value={set.reps}
                          step={1}
                          max={500}
                          onChange={(reps) =>
                            update(index, {
                              ...item,
                              sets: item.sets.map((value, i) =>
                                i === setIndex ? { ...value, reps } : value,
                              ),
                            })
                          }
                        />
                      )}
                      <Stepper
                        label="Load"
                        value={set.loadKg ?? 0}
                        step={2.5}
                        max={500}
                        suffix="kg"
                        onChange={(loadKg) =>
                          update(index, {
                            ...item,
                            sets: item.sets.map((value, i) =>
                              i === setIndex ? { ...value, loadKg: loadKg || null } : value,
                            ),
                          })
                        }
                      />
                      {item.sets.length > 1 && (
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Remove set ${setIndex + 1}`}
                          onClick={() =>
                            update(index, {
                              ...item,
                              sets: item.sets.filter((_, i) => i !== setIndex),
                            })
                          }
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                  <div className={l.exerciseFoot}>
                    <button
                      type="button"
                      className={s.addSet}
                      disabled={item.sets.length >= 12}
                      onClick={() =>
                        update(index, { ...item, sets: [...item.sets, { ...item.sets.at(-1)! }] })
                      }
                    >
                      <Plus size={16} aria-hidden="true" /> Add set
                    </button>
                    <label className={l.check}>
                      <input
                        type="checkbox"
                        checked={!!item.perSide}
                        onChange={(event) =>
                          update(index, { ...item, perSide: event.target.checked || undefined })
                        }
                      />
                      Each side
                    </label>
                  </div>
                </li>
              );
            })}
          </ol>

          {rest !== null && (
            <div className={l.activeRest}>
              <b className={s.restLeft} role="timer" aria-live="off">
                Rest {rest}s
              </b>
              <button
                type="button"
                className="icon-button"
                aria-label="Stop rest timer"
                onClick={() => setRest(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          <details className={l.more}>
            <summary>
              <span>More details</span>
              <small>{moreParts.length ? moreParts.join(' · ') : 'Optional'}</small>
            </summary>
            <div className={l.moreBody}>
              <div className={l.numbers}>
                <div>
                  <span>Body weight</span>
                  <Stepper
                    label="Body weight"
                    value={bodyweight ?? 0}
                    step={0.5}
                    max={300}
                    suffix="kg"
                    onChange={(value) => setWeight(value >= 25 ? value : null)}
                  />
                </div>
                <div>
                  <span>Session length</span>
                  <Stepper
                    label="Session length in minutes"
                    value={sessionMinutes}
                    step={5}
                    min={1}
                    max={240}
                    suffix="min"
                    onChange={(value) => setMinutes(value)}
                  />
                </div>
              </div>
              <div className={s.restRow} role="group" aria-label="Rest timer">
                <span>
                  <Timer size={16} aria-hidden="true" /> Rest
                </span>
                {[60, 90, 120].map((seconds) => (
                  <button key={seconds} type="button" onClick={() => setRest(seconds)}>
                    {seconds}s
                  </button>
                ))}
              </div>
              <div className={s.energy} role="group" aria-label="How did they feel?">
                <span>Energy</span>
                {ENERGY.map((face, index) => (
                  <button
                    key={face}
                    type="button"
                    aria-pressed={energy === index + 1}
                    aria-label={`Energy ${index + 1} of 5`}
                    onClick={() => setEnergy(index + 1)}
                  >
                    {face}
                  </button>
                ))}
              </div>
              <label className={s.note}>
                Coach note
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Cues, pain or tightness, wins, anything to remember next time"
                />
              </label>
            </div>
          </details>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
      <footer className={`${s.sessionFoot} ${l.foot}`}>
        <span>
          {totals.sets} sets · {totals.reps} reps
          {totals.volume ? ` · ${totals.volume} kg` : ''} · ~{burn.kcal} kcal
          <small className={l.estimate}>
            {burn.weightAssumed
              ? ` estimate at ${burn.weightKg} kg (add body weight)`
              : ' estimate'}
          </small>
        </span>
        <button
          type="button"
          className="button dark"
          disabled={busy || !items.length}
          onClick={() => void save()}
        >
          {busy ? 'Saving…' : 'Save to logbook'}
        </button>
      </footer>
    </Modal>
  );
}

export function MealLog({
  member,
  demo,
  onClose,
}: {
  member: LogbookMember;
  demo: boolean;
  onClose: () => void;
}) {
  const { detail, error: loadError, reload } = useLogbookDetail(member.id, demo);
  const today = studioDay(new Date());
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const entries = (detail?.nutrition?.entries ?? []).filter((entry) => entry.date === date);
  const eaten = entries.reduce((sum, entry) => sum + (entry.calories ?? 0), 0);
  const protein = entries.reduce((sum, entry) => sum + (entry.protein ?? 0), 0);
  const target = detail?.nutrition?.target?.calories ?? null;
  async function post(body: Record<string, unknown>) {
    await fetchJson('/api/studio-floor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: member.id, ...body }),
    });
  }
  async function save(parsed: FoodParse, meal: FoodMeal) {
    setBusy(true);
    setError('');
    try {
      if (!demo)
        for (const entry of journalEntries(parsed, meal))
          await post({ action: 'meal', id: crypto.randomUUID(), date, ...entry });
      toast.show(
        demo
          ? 'Sample studio: the meal is not saved.'
          : `${meal} logged for ${member.name} · ~${parsed.total.kcal} kcal`,
        'success',
      );
      reload();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The meal could not be saved. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Food · ${member.name}`}
      onClose={onClose}
      wide
      className={`${s.logModal} ${l.dialog}`}
    >
      <div className={`${s.modalBody} ${l.body}`}>
        <div className={s.session}>
          {!member.hasAccount ? (
            <p className={s.hint}>
              {member.name} has no app account yet, so there is no food journal to log into. Invite
              them to the app first.
            </p>
          ) : (
            <>
              <div className={s.sessionBar}>
                <label className={l.inline}>
                  Day
                  <input
                    type="date"
                    value={date}
                    min={daysBefore(today, 30)}
                    max={today}
                    onChange={(event) => event.target.value && setDate(event.target.value)}
                  />
                </label>
                <span className={l.dayTotal} aria-live="polite">
                  {Math.round(eaten)} kcal · {Math.round(protein)} g protein
                  {target ? ` · target ${target}` : ''}
                </span>
              </div>
              <FoodWriter label="What did they eat?" busy={busy} onSave={save} />
              {(error || loadError) && (
                <p className="inline-error" role="alert">
                  {error || loadError}
                </p>
              )}
              <section aria-label={`Food on ${date}`}>
                {!entries.length ? (
                  <p className={s.hint}>
                    Nothing logged for this day yet
                    {detail?.nutrition && !detail.nutrition.shared
                      ? '. The member’s own entries stay private unless they share their journal.'
                      : '.'}
                  </p>
                ) : (
                  <ul className={l.entries}>
                    {entries.map((entry) => (
                      <li key={entry.id}>
                        <span>
                          <b>{entry.meal}</b> {entry.description}
                          {entry.byCoach ? <small> · logged by coach</small> : null}
                        </span>
                        <span>{entry.calories === null ? '—' : `${entry.calories} kcal`}</span>
                        {entry.byCoach && !demo ? (
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`Remove ${entry.meal}: ${entry.description}`}
                            onClick={async () => {
                              try {
                                await post({ action: 'removeMeal', id: entry.id });
                                reload();
                              } catch (e) {
                                setError(e instanceof Error ? e.message : 'Could not remove it.');
                              }
                            }}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        ) : (
                          <span />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <p className={s.hint}>Food values are typical servings, an estimate.</p>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** The journal entries for a parsed line: one food entry for the meal, one for water. */
export function journalEntries(parsed: FoodParse, meal: FoodMeal) {
  const entries: {
    meal: Meal;
    description: string;
    calories: number | null;
    protein: number | null;
    carbs: number | null;
    fat: number | null;
    waterMl: number;
  }[] = [];
  if (parsed.items.length)
    entries.push({
      meal,
      description: describeFoods(parsed.items),
      calories: parsed.total.kcal,
      protein: parsed.total.protein,
      carbs: parsed.total.carbs,
      fat: parsed.total.fat,
      waterMl: 0,
    });
  if (parsed.waterMl)
    entries.push({
      meal: 'Water',
      description: `Water ${parsed.waterMl} ml`,
      calories: null,
      protein: null,
      carbs: null,
      fat: null,
      waterMl: parsed.waterMl,
    });
  return entries;
}
