'use client';
/**
 * "Write what you ate": a plain-words food box backed by the Geez food model. As the person
 * types ("2 idli, 1 cup sambar, filter coffee") it shows each food it understood with its
 * calories and protein, the words it did not recognise (never counted or guessed), and the
 * total; the meal is guessed from the foods and the time and can be changed. Used by the
 * trainee's journal and by the coach's food logger.
 */
import { useId, useMemo, useState } from 'react';
import { MealPhoto } from './meal-photo';
import { NotebookPen } from 'lucide-react';
import { likelyMeal, parseFoodText, type FoodParse } from '@/lib/food-model';
import { mealForHour, MEAL_ORDER, type Meal } from '@/lib/nutrition-foods';
import s from './studio-floor.module.css';
import l from './coach-logbook.module.css';

export type FoodMeal = Exclude<Meal, 'Water'>;

export function FoodWriter({
  photoEnabled = false,
  label = 'Write what you ate',
  busy,
  onSave,
}: {
  photoEnabled?: boolean;
  label?: string;
  busy: boolean;
  /** Resolves true when saved, which clears the box. */
  onSave: (parsed: FoodParse, meal: FoodMeal) => Promise<boolean>;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [meal, setMeal] = useState<FoodMeal | ''>('');
  // The studio hour (IST) when the box opened, for the default meal.
  const [hour] = useState(() => new Date(Date.now() + 330 * 60_000).getUTCHours());
  const parsed = useMemo(() => parseFoodText(text), [text]);
  const chosen = meal || likelyMeal(parsed.items, mealForHour(hour));
  const ready = parsed.items.length > 0 || parsed.waterMl > 0;
  return (
    <section className={l.notebook}>
      {photoEnabled && (
        <MealPhoto
          onResult={(line) =>
            setText((current) => [current, line].filter(Boolean).join(', ').slice(0, 1000))
          }
        />
      )}
      <label htmlFor={`${id}-text`}>
        <NotebookPen size={16} aria-hidden="true" /> {label}
      </label>
      <textarea
        id={`${id}-text`}
        rows={2}
        maxLength={1000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="2 idli, 1 cup sambar, filter coffee · chicken breast 150g, 1 cup rice"
      />
      {(ready || parsed.unknown.length > 0) && (
        <div className={l.preview} aria-live="polite">
          <ul>
            {parsed.items.map((item, index) => (
              <li key={`${item.food.id}-${index}`}>
                <span>
                  {item.food.name} <small>{item.portion}</small>
                </span>
                <b>
                  {item.kcal} kcal · {item.protein} g protein
                </b>
              </li>
            ))}
            {parsed.waterMl > 0 && (
              <li>
                <span>Water</span>
                <b>{parsed.waterMl} ml</b>
              </li>
            )}
          </ul>
          {parsed.unknown.length > 0 && (
            <p className={l.skipped}>
              Not in the food list, so not counted: {parsed.unknown.join(' · ')}. Add it below with
              its calories.
            </p>
          )}
          {parsed.items.length > 0 && (
            <p className={l.totalLine}>
              Total ~{parsed.total.kcal} kcal · {parsed.total.protein} g protein ·{' '}
              {parsed.total.carbs} g carbs · {parsed.total.fat} g fat · {parsed.total.fiber} g fibre
            </p>
          )}
        </div>
      )}
      <div className={s.chips} role="group" aria-label="Meal">
        {MEAL_ORDER.filter((value): value is FoodMeal => value !== 'Water').map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={chosen === value}
            onClick={() => setMeal(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <div className={l.notebookActions}>
        <button
          type="button"
          className="button dark"
          disabled={busy || !ready}
          onClick={async () => {
            if (await onSave(parsed, chosen)) {
              setText('');
              setMeal('');
            }
          }}
        >
          {busy ? 'Saving…' : `Add to ${chosen.toLowerCase()}`}
        </button>
      </div>
    </section>
  );
}
