'use client';
import { useState } from 'react';
import { emptyWeek, mealIdeas, mealShopping, mealSlots, weekDays } from '@/lib/meal-plan';
import { parseFoodText } from '@/lib/food-model';
import type { MealWeek } from '@/lib/nutrition';
import type { QuickFood } from '@/lib/nutrition-foods';
import s from './meal-planner.module.css';

export function MealPlanner({
  initial,
  date,
  own,
  busy,
  save,
  prefill,
}: {
  initial?: MealWeek | null;
  date: string;
  own: boolean;
  busy: boolean;
  save: (week: MealWeek) => Promise<boolean>;
  prefill: (food: QuickFood) => void;
}) {
  const today = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const [day, selectDay] = useState(today);
  const [week, setWeek] = useState<MealWeek>(() => initial ?? emptyWeek());
  const [veg, setVeg] = useState(true);
  const shopping = mealShopping(week);
  const dirty = JSON.stringify(week) !== JSON.stringify(initial ?? emptyWeek());
  const update = (slot: keyof MealWeek[number], value: string) =>
    setWeek((current) => current.map((row, i) => (i === day ? { ...row, [slot]: value } : row)));
  return (
    <details className={s.plan}>
      <summary>Weekly meal plan {dirty ? '· Unsaved changes' : ''}</summary>
      <p>
        Plan a repeating week. Check ingredients for allergies and adjust portions to your needs.
        Estimates vary with preparation.
      </p>
      <div className={s.days} role="group" aria-label="Day of meal plan">
        {weekDays.map((name, i) => (
          <button
            key={name}
            type="button"
            aria-label={name}
            aria-pressed={day === i}
            onClick={() => selectDay(i)}
          >
            {name.slice(0, 3)}
          </button>
        ))}
      </div>
      <div className={s.toolbar}>
        <h3>{weekDays[day]}</h3>
        <label>
          <input type="checkbox" checked={veg} onChange={(e) => setVeg(e.target.checked)} />{' '}
          Vegetarian suggestions only
        </label>
      </div>
      <div className={s.grid}>
        {mealSlots.map((slot) => {
          const line = week[day][slot];
          const parsed = parseFoodText(line);
          const recipe = mealIdeas.find((idea) => idea.line === line);
          const complete = parsed.items.length > 0 && !parsed.unknown.length;
          const { kcal, protein, fiber, carbs, fat } = parsed.total;
          return (
            <article key={slot}>
              <label>
                {slot}
                <input
                  value={line}
                  disabled={busy}
                  maxLength={120}
                  onChange={(e) => update(slot, e.target.value)}
                  placeholder="Enter foods and amounts"
                />
              </label>
              <select
                aria-label={slot + ' suggestions'}
                value=""
                disabled={busy}
                onChange={(e) => update(slot, e.target.value)}
              >
                <option value="" disabled>
                  {line ? 'Swap meal' : 'Choose a meal'}
                </option>
                {mealIdeas
                  .filter((idea) => idea.slot === slot && (!veg || !('meat' in idea)))
                  .map((idea) => (
                    <option key={idea.line}>{idea.line}</option>
                  ))}
              </select>
              {recipe && <p>{recipe.method}</p>}
              {line && (
                <p>
                  {complete
                    ? `≈ ${kcal} kcal · ${protein} g protein · ${fiber} g fibre`
                    : 'No complete estimate. Check the food names and portions.'}
                </p>
              )}
              {complete && own && day === today && (
                <button
                  type="button"
                  className="button outline"
                  disabled={busy}
                  onClick={() =>
                    prefill({
                      name: line,
                      id: slot,
                      meal: slot,
                      emoji: '',
                      calories: Math.round(kcal),
                      protein,
                      carbs,
                      fat,
                      waterMl: parsed.waterMl,
                    })
                  }
                >
                  Review in journal
                </button>
              )}
            </article>
          );
        })}
      </div>
      <details>
        <summary>Weekly shopping and preparation</summary>
        {shopping.ingredients.length > 0 && (
          <p>Groceries for suggested recipes · {shopping.ingredients.join(', ')}</p>
        )}
        {shopping.custom.length > 0 && (
          <p>Also shop for these custom meals · {shopping.custom.join(' / ')}</p>
        )}
        <p>Prepared portions for the week, measured after cooking</p>
        <ul>
          {shopping.portions.map((row) => (
            <li key={row.name}>
              {row.name} · {row.total}
            </li>
          ))}
        </ul>
      </details>
      <div className={s.toolbar}>
        <button
          type="button"
          className="button dark"
          onClick={() => save(week)}
          disabled={!dirty || busy}
        >
          Save weekly plan
        </button>
        <button
          type="button"
          className="button outline"
          disabled={!dirty || busy}
          onClick={() => setWeek(initial ?? emptyWeek())}
        >
          Undo changes
        </button>
      </div>
    </details>
  );
}
