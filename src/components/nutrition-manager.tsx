'use client';
import { MealPlanner } from './meal-planner';
import { FoodWriter } from './food-writer';
import { journalEntries } from './coach-logbook';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { WorkspaceData } from '@/lib/types';
import { fetchJson } from '@/lib/client';
import {
  emptyNutritionProfile,
  nutritionTotals,
  nutritionCommandSchema,
  type NutritionData,
  type NutritionEntry,
  type NutritionProfile,
} from '@/lib/nutrition';
import { addDays, studioToday } from '@/lib/studio-operations';
import { ChevronLeft, ChevronRight, Droplets, Flame } from 'lucide-react';
import {
  MEAL_EMOJI,
  MEAL_ORDER,
  QUICK_FOODS,
  loggingStreak,
  macroSplit,
  mealForHour,
  type Meal,
  type QuickFood,
} from '@/lib/nutrition-foods';
import { CalorieTracker } from './calorie-tracker';

/** Progress toward an optional target as a ring (CSS conic gradient). */
function Ring({ value, target, tone }: { value: number; target: number | null; tone: string }) {
  const share = target ? Math.min(1, value / target) : 0;
  return (
    <span
      className="nutrition-ring"
      data-tone={tone}
      data-over={target !== null && value > target ? 'true' : undefined}
      style={{ '--share': share } as React.CSSProperties}
      aria-hidden="true"
    >
      <span>{target ? `${Math.round((value / target) * 100)}%` : '–'}</span>
    </span>
  );
}

const istHour = () => new Date(Date.now() + 330 * 60_000).getUTCHours();
/** Quick-add tabs, in the order of the day. */
const QUICK_MEALS: QuickFood['meal'][] = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
const blank = (): NutritionData => ({
  profile: { ...emptyNutritionProfile },
  entries: [],
  canEditJournal: true,
});
export function NutritionManager({
  workspace,
  initialClient,
}: {
  workspace: WorkspaceData;
  initialClient?: string | null;
}) {
  const [userId, setUserId] = useState(
    workspace.clients.find((c) => c.id === initialClient)?.id ?? workspace.user.id,
  );
  const [date, setDate] = useState(studioToday);
  const [data, setData] = useState<NutritionData | null>(null);
  const [draft, setDraft] = useState<NutritionProfile>({ ...emptyNutritionProfile });
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<NutritionEntry | null>(null);
  // A quick-add food prefills the form; the member adjusts it before saving.
  const [prefill, setPrefill] = useState<(QuickFood & { key: string }) | null>(null);
  // Quick-add foods are shown one meal at a time, starting with the meal of the hour.
  const [foodMeal, setFoodMeal] = useState<QuickFood['meal']>(() => mealForHour(istHour()));
  const request = useRef(0),
    // Sample journals are kept per person so a coach never overwrites their own.
    demo = useRef<Record<string, NutritionData>>({}),
    mutation = useRef(false);
  const own = userId === workspace.user.id;
  const url = `/api/nutrition?userId=${encodeURIComponent(userId)}&date=${date}`;
  useEffect(() => {
    const current = ++request.current;
    const controller = new AbortController();
    setLoading(true);
    setData(null);
    setError('');
    setNotice('');
    setEditing(null);
    setPrefill(null);
    const result = workspace.demo
      ? Promise.resolve({ ...(demo.current[userId] ?? blank()), canEditJournal: own })
      : fetchJson<NutritionData>(url, { signal: controller.signal });
    result
      .then((next) => {
        if (current === request.current) {
          setData(next);
          setDraft(next.profile);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      ++request.current;
      controller.abort();
    };
  }, [url, workspace.demo, own]);
  async function save(command: unknown) {
    if (mutation.current) return false;
    mutation.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    const current = request.current;
    try {
      const c = nutritionCommandSchema.parse(command);
      if (workspace.demo) {
        const base = demo.current[userId] ?? blank();
        const next = { ...base, entries: [...base.entries], profile: { ...base.profile } };
        if (c.action === 'entry')
          next.entries = [c.entry, ...next.entries.filter((e) => e.id !== c.entry.id)];
        if (c.action === 'remove') next.entries = next.entries.filter((e) => e.id !== c.id);
        if (c.action === 'mealPlan') next.profile.weeklyMeals = c.week;
        if (c.action === 'sharing') next.profile.shareWithCoach = c.shareWithCoach;
        if (c.action === 'targets') next.profile = { ...next.profile, ...c.profile };
        demo.current[userId] = next;
        if (current === request.current) {
          setData(next);
          setDraft(next.profile);
        }
      } else {
        await fetchJson('/api/nutrition', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(c),
        });
        const next = await fetchJson<NutritionData>(url);
        if (current === request.current) {
          setData(next);
          setDraft(next.profile);
        }
      }
      if (current === request.current) {
        setNotice(
          workspace.demo ? 'Sample journal updated for this visit.' : 'Nutrition journal saved.',
        );
        setEditing(null);
      }
      return true;
    } catch (e) {
      if (current === request.current) setError(e instanceof Error ? e.message : 'Unable to save.');
      return false;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }
  async function addEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      f = new FormData(form);
    const number = (key: string) =>
      String(f.get(key) ?? '').trim() === '' ? null : Number(f.get(key));
    if (
      (await save({
        action: 'entry',
        entry: {
          id: editing?.id ?? crypto.randomUUID(),
          date,
          meal: f.get('meal'),
          description: f.get('description'),
          calories: number('calories'),
          protein: number('protein'),
          carbs: number('carbs'),
          fat: number('fat'),
          waterMl: number('waterMl') ?? 0,
        },
      })) &&
      form.isConnected
    ) {
      form.reset();
      setPrefill(null);
    }
  }
  function addWater(ml: number) {
    void save({
      action: 'entry',
      entry: {
        id: crypto.randomUUID(),
        date,
        meal: 'Water',
        description: `Water ${ml} ml`,
        calories: null,
        protein: null,
        carbs: null,
        fat: null,
        waterMl: ml,
      },
    });
  }
  const entries = (data?.entries.filter((e) => e.date === date) ?? []).sort(
    (a, b) => MEAL_ORDER.indexOf(a.meal as Meal) - MEAL_ORDER.indexOf(b.meal as Meal),
  );
  const total = nutritionTotals(entries);
  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
  const today = studioToday();
  const logged = new Set(data?.entries.map((e) => e.date) ?? []);
  const streak = loggingStreak(logged, today);
  const split = macroSplit(total.protein.value, total.carbs.value, total.fat.value);
  const form = editing ?? prefill;
  return (
    <section className="nutrition-workspace">
      <div className="page-heading">
        <div>
          <span className="eyebrow">EVERYDAY NUTRITION</span>
          <h1>Nutrition</h1>
          <p>Log what you eat and drink. Set your own targets or review them with your coach.</p>
        </div>
      </div>
      <div className="nutrition-toolbar">
        <label>
          Journal date
          <input
            type="date"
            value={date}
            max={studioToday()}
            min={addDays(studioToday(), -366)}
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
        </label>
        {(workspace.permissions?.coach || workspace.demo) && (
          <label>
            Nutrition journal
            <select value={userId} disabled={busy} onChange={(e) => setUserId(e.target.value)}>
              <option value={workspace.user.id}>My journal</option>
              {workspace.clients
                .filter((c) => c.id !== workspace.user.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      <div className="nutrition-days" role="group" aria-label="Choose a day">
        <button
          type="button"
          className="icon-button"
          aria-label="Previous week"
          disabled={busy || addDays(date, -7) < addDays(today, -366)}
          onClick={() => setDate(addDays(date, -7))}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        {days.map((day) => (
          <button
            key={day}
            type="button"
            className="nutrition-day"
            aria-pressed={day === date}
            disabled={busy}
            onClick={() => setDate(day)}
            aria-label={`${new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: 'UTC',
            })}${logged.has(day) ? ', logged' : ''}`}
          >
            <small>
              {new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', {
                weekday: 'short',
                timeZone: 'UTC',
              })}
            </small>
            <b>{Number(day.slice(8))}</b>
            <i data-logged={logged.has(day) || undefined} />
          </button>
        ))}
        <button
          type="button"
          className="icon-button"
          aria-label="Next week"
          disabled={busy || date >= today}
          onClick={() => setDate(addDays(date, 7) > today ? today : addDays(date, 7))}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="inline-notice" role="status">
          {notice}
        </p>
      )}
      {loading && <p role="status">Loading journal…</p>}
      {!loading && !data && (
        <p>
          Ask the member to enable nutrition sharing. Only their current authorized coach or studio
          admin can view a shared journal.
        </p>
      )}
      {data && (
        <>
          {own && (
            <label className="nutrition-sharing">
              <input
                type="checkbox"
                checked={data.profile.shareWithCoach}
                disabled={busy}
                onChange={(e) => {
                  const shareWithCoach = e.target.checked,
                    previous = data;
                  setData({ ...data, profile: { ...data.profile, shareWithCoach } });
                  void save({ action: 'sharing', shareWithCoach }).then((ok) => {
                    if (!ok) setData(previous);
                  });
                }}
              />
              Share my nutrition journal and targets with my current coach and studio admins
            </label>
          )}
          <CalorieTracker
            entries={data.entries}
            date={date}
            days={days}
            target={data.profile.calories}
            burned={data.burned?.[date] ?? null}
            own={own}
            canSetTarget
            busy={busy}
            onUseTarget={async (calories) => {
              const profile = { ...data.profile, ...draft, calories };
              setDraft(profile);
              return save({
                action: 'targets',
                userId,
                profile: {
                  calories: profile.calories,
                  protein: profile.protein,
                  waterMl: profile.waterMl,
                  preferences: profile.preferences,
                  guidance: profile.guidance,
                },
              });
            }}
          />
          <div className="nutrition-stats" aria-label="Logged nutrition totals">
            <article>
              <Ring value={total.calories.value} target={data.profile.calories} tone="energy" />
              <span>Logged energy</span>
              <strong>
                {total.calories.known ? `${total.calories.value} kcal` : 'Not entered'}
              </strong>
              <small>
                {data.profile.calories === null
                  ? 'No energy target'
                  : `Target ${data.profile.calories} kcal`}{' '}
                · {total.calories.known}/{total.calories.total} entries include energy
              </small>
            </article>
            <article>
              <Ring value={total.protein.value} target={data.profile.protein} tone="protein" />
              <span>Logged protein</span>
              <strong>{total.protein.known ? `${total.protein.value} g` : 'Not entered'}</strong>
              <small>
                {data.profile.protein === null
                  ? 'No protein target'
                  : `Target ${data.profile.protein} g`}
              </small>
            </article>
            <article>
              <Ring value={total.waterMl} target={data.profile.waterMl} tone="water" />
              <span>Water</span>
              <strong>{total.waterMl} ml</strong>
              <small>
                {data.profile.waterMl === null
                  ? 'No water target'
                  : `Target ${data.profile.waterMl} ml`}
              </small>
              {own && (
                <span className="nutrition-water">
                  {[250, 500].map((ml) => (
                    <button
                      key={ml}
                      type="button"
                      className="button outline small-button"
                      disabled={busy}
                      onClick={() => addWater(ml)}
                    >
                      <Droplets size={14} aria-hidden="true" /> +{ml} ml
                    </button>
                  ))}
                </span>
              )}
            </article>
          </div>
          {split && (
            <div className="nutrition-split" aria-label="Energy from protein, carbs and fat">
              <div className="nutrition-split-bar" aria-hidden="true">
                <i data-macro="protein" style={{ width: `${split.protein}%` }} />
                <i data-macro="carbs" style={{ width: `${split.carbs}%` }} />
                <i data-macro="fat" style={{ width: `${split.fat}%` }} />
              </div>
              <p>
                <span data-macro="protein">Protein {split.protein}%</span>
                <span data-macro="carbs">Carbs {split.carbs}%</span>
                <span data-macro="fat">Fat {split.fat}%</span>
              </p>
            </div>
          )}
          <MealPlanner
            key={userId + date}
            date={date}
            busy={busy}
            own={own && !editing}
            initial={data.profile.weeklyMeals}
            save={(week) => save({ action: 'mealPlan', userId, week })}
            prefill={(food) => {
              setPrefill({ ...food, key: crypto.randomUUID() });
              requestAnimationFrame(() =>
                document.getElementById('journal-entry-description')?.focus(),
              );
            }}
          />
          <div className="nutrition-grid">
            <section className="panel nutrition-journal">
              <h2>{own ? 'Your food & water journal' : 'Shared journal'}</h2>
              <p>Amounts are entered by the member. Missing nutrition values remain unknown.</p>
              {entries.length ? (
                <ul className="nutrition-entry-list">
                  {entries.map((e) => (
                    <li key={e.id}>
                      <span className="nutrition-meal" aria-hidden="true">
                        {MEAL_EMOJI[e.meal as Meal] ?? '🍽️'}
                      </span>
                      <div>
                        <span className="eyebrow">
                          {e.meal}
                          {e.byCoach ? ' · logged by your coach' : ''}
                        </span>
                        <strong>{e.description}</strong>
                        <small>
                          {[
                            e.calories !== null && `${e.calories} kcal`,
                            e.protein !== null && `${e.protein} g protein`,
                            e.carbs !== null && `${e.carbs} g carbs`,
                            e.fat !== null && `${e.fat} g fat`,
                            e.waterMl > 0 && `${e.waterMl} ml water`,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Nutrition values not entered'}
                        </small>
                      </div>
                      {own && (
                        <div>
                          <button
                            className="button outline small-button"
                            disabled={busy}
                            onClick={() => setEditing(e)}
                            aria-label={`Edit ${e.description}`}
                          >
                            Edit
                          </button>
                          <button
                            className="text-link"
                            disabled={busy}
                            onClick={() => void save({ action: 'remove', id: e.id })}
                            aria-label={`Delete ${e.description}`}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No entries for this day.</p>
              )}
              {own && !editing && (
                <FoodWriter
                  key={date + userId}
                  photoEnabled={data.photoEnabled}
                  busy={busy}
                  onSave={async (parsed, meal) => {
                    let saved = true;
                    for (const entry of journalEntries(parsed, meal))
                      saved =
                        saved &&
                        (await save({
                          action: 'entry',
                          entry: { id: crypto.randomUUID(), date, ...entry },
                        }));
                    return saved;
                  }}
                />
              )}
              {own && !editing && (
                <div className="nutrition-quick">
                  <h3>Quick add</h3>
                  <p>Approximate values for a typical serving. Adjust to your portion, then add.</p>
                  <div className="nutrition-quick-meals" role="group" aria-label="Quick add meal">
                    {QUICK_MEALS.map((meal) => (
                      <button
                        key={meal}
                        type="button"
                        aria-pressed={foodMeal === meal}
                        onClick={() => setFoodMeal(meal)}
                      >
                        {meal}
                      </button>
                    ))}
                  </div>
                  <ul className="nutrition-quick-list" aria-label={`${foodMeal} foods`}>
                    {QUICK_FOODS.filter((food) => food.meal === foodMeal).map((food) => (
                      <li key={food.id}>
                        <button
                          type="button"
                          className="nutrition-chip"
                          aria-pressed={prefill?.id === food.id}
                          disabled={busy}
                          onClick={() => setPrefill({ ...food, key: crypto.randomUUID() })}
                        >
                          <span className="nutrition-chip-icon" aria-hidden="true">
                            {food.emoji}
                          </span>
                          <span className="nutrition-chip-text">
                            <strong>{food.name}</strong>
                            <small>
                              {food.calories} kcal · {food.protein} g protein
                            </small>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {own && (
                <form
                  key={editing?.id ?? prefill?.key ?? 'new'}
                  onSubmit={addEntry}
                  className="nutrition-form"
                >
                  <h3>{editing ? 'Edit entry' : 'Add an entry'}</h3>
                  <label>
                    Meal
                    <select name="meal" defaultValue={form?.meal ?? mealForHour(istHour())}>
                      {['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Water'].map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Food or drink
                    <input
                      id="journal-entry-description"
                      name="description"
                      required
                      maxLength={500}
                      defaultValue={editing?.description ?? prefill?.name ?? ''}
                      placeholder="Oats, fruit and yogurt"
                    />
                  </label>
                  <div className="nutrition-fields">
                    {[
                      ['calories', 'Energy (kcal)', 20000],
                      ['protein', 'Protein (g)', 1000],
                      ['carbs', 'Carbohydrates (g)', 2000],
                      ['fat', 'Fat (g)', 1000],
                      ['waterMl', 'Water (ml)', 20000],
                    ].map(([key, label, max]) => (
                      <label key={key}>
                        {label}
                        <input
                          name={String(key)}
                          type="number"
                          min="0"
                          max={Number(max)}
                          step={key === 'calories' || key === 'waterMl' ? 1 : 0.1}
                          defaultValue={
                            (form?.[key as keyof NutritionEntry & keyof QuickFood] as
                              number | null | undefined) ?? ''
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <button className="button dark" disabled={busy}>
                    {busy ? 'Saving…' : editing ? 'Update entry' : 'Add entry'}
                  </button>
                  {(editing || prefill) && (
                    <button
                      className="text-link"
                      type="button"
                      onClick={() => {
                        setEditing(null);
                        setPrefill(null);
                      }}
                    >
                      {editing ? 'Cancel editing' : 'Clear'}
                    </button>
                  )}
                </form>
              )}
            </section>
            <aside className="panel nutrition-targets">
              <h2>Targets & guidance</h2>
              <p>
                Targets are optional, explicitly entered values. Agree them with an appropriately
                qualified professional.
              </p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void save({ action: 'targets', userId, profile: draft });
                }}
                className="nutrition-form"
              >
                {(
                  [
                    ['calories', 'Daily energy (kcal)', 20000],
                    ['protein', 'Daily protein (g)', 1000],
                    ['waterMl', 'Daily water (ml)', 20000],
                  ] as const
                ).map(([key, label, max]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      min="0"
                      max={max}
                      step={key === 'protein' ? 0.1 : 1}
                      value={draft[key] ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          [key]: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  Food preferences & dietary requirements
                  <textarea
                    maxLength={1000}
                    value={draft.preferences}
                    onChange={(e) => setDraft({ ...draft, preferences: e.target.value })}
                  />
                </label>
                <label>
                  Agreed nutrition guidance
                  <textarea
                    maxLength={2000}
                    value={draft.guidance}
                    onChange={(e) => setDraft({ ...draft, guidance: e.target.value })}
                  />
                </label>
                <button className="button dark" disabled={busy}>
                  Save targets
                </button>
              </form>
              {data.profile.updatedAt && (
                <small>
                  Last updated {new Date(data.profile.updatedAt).toLocaleDateString()} ·{' '}
                  {data.profile.updatedById === workspace.user.id
                    ? 'by you'
                    : 'by the member or their authorized coach'}
                </small>
              )}
            </aside>
          </div>
          <section className="panel nutrition-week">
            <h2>Seven-day journal consistency</h2>
            {streak > 0 && (
              <p className="nutrition-streak">
                <Flame size={16} aria-hidden="true" /> {streak}-day logging streak. Keep it going!
              </p>
            )}
            <div>
              {days.map((day) => {
                const rows = data.entries.filter((e) => e.date === day);
                return (
                  <article key={day}>
                    <span>
                      {new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', {
                        weekday: 'short',
                        day: 'numeric',
                        timeZone: 'UTC',
                      })}
                    </span>
                    <strong>{rows.length}</strong>
                    <small>{rows.length === 1 ? 'entry' : 'entries'}</small>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
