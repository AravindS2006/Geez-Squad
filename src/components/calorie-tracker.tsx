'use client';
/**
 * Calorie tracker at the top of the nutrition journal: calories left today against the target
 * (a big ring), where today's calories came from (per meal), the last seven days against the
 * target, and a target estimator for members who have not set one. Values come from the
 * member's own journal; entries without energy are counted and called out, never guessed.
 */
import { useState } from 'react';
import { Calculator, Flame, Target } from 'lucide-react';
import type { NutritionEntry } from '@/lib/nutrition';
import {
  ACTIVITY_FACTORS,
  calorieDay,
  calorieWeek,
  estimateDailyCalories,
  GOAL_ADJUST,
  type ActivityLevel,
  type CalorieGoal,
  type Sex,
} from '@/lib/calorie-math';
import { MEAL_EMOJI } from '@/lib/nutrition-foods';
import { BarChart } from './primitives/bar-chart';
import s from './calorie-tracker.module.css';

const kcal = (value: number) => Math.round(value).toLocaleString('en-IN');
const weekday = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });

export function CalorieTracker({
  entries,
  date,
  days,
  target,
  own,
  canSetTarget,
  busy,
  onUseTarget,
  burned = null,
}: {
  /** The journal window (the seven days ending on `date`). */
  entries: NutritionEntry[];
  date: string;
  days: string[];
  target: number | null;
  own: boolean;
  canSetTarget: boolean;
  busy: boolean;
  onUseTarget: (calories: number) => Promise<boolean>;
  /** Estimated kcal burned in training on `date`, or null when none was logged. */
  burned?: number | null;
}) {
  const day = calorieDay(
    entries.filter((entry) => entry.date === date),
    target,
  );
  const week = calorieWeek(entries, days);
  const logged = week.filter((item) => item.kcal > 0);
  const average = logged.length
    ? logged.reduce((sum, item) => sum + item.kcal, 0) / logged.length
    : 0;
  const onTarget = target
    ? logged.filter((item) => item.kcal >= target * 0.9 && item.kcal <= target * 1.05).length
    : 0;
  const [estimating, setEstimating] = useState(false);
  const headline =
    day.status === 'none'
      ? `${kcal(day.eaten)} kcal`
      : day.remaining! >= 0
        ? `${kcal(day.remaining!)} kcal`
        : `${kcal(-day.remaining!)} kcal`;
  const sub =
    day.status === 'none'
      ? 'eaten · no daily target yet'
      : day.remaining! >= 0
        ? 'left today'
        : 'over today';
  return (
    <section className={s.tracker} aria-labelledby="calorie-title">
      <header className={s.head}>
        <h2 id="calorie-title">
          <Flame size={18} aria-hidden="true" /> Calories
        </h2>
        {canSetTarget && (
          <button
            type="button"
            className={s.link}
            aria-expanded={estimating}
            onClick={() => setEstimating((value) => !value)}
          >
            <Calculator size={15} aria-hidden="true" />
            {target ? 'Recalculate target' : 'Find my target'}
          </button>
        )}
      </header>
      <div className={s.grid}>
        <div
          className={s.ring}
          data-status={day.status}
          style={{ '--share': day.share } as React.CSSProperties}
          role="img"
          aria-label={
            day.status === 'none'
              ? `${kcal(day.eaten)} kcal eaten, no daily target set`
              : `${kcal(day.eaten)} of ${kcal(target!)} kcal eaten, ${headline} ${sub}`
          }
        >
          <span>
            <b>{headline}</b>
            <small>{sub}</small>
          </span>
        </div>
        <dl className={s.summary}>
          <div>
            <dt>Eaten</dt>
            <dd>{kcal(day.eaten)}</dd>
          </div>
          <div>
            <dt>Target</dt>
            <dd>{target ? kcal(target) : '—'}</dd>
          </div>
          <div>
            <dt>{day.remaining !== null && day.remaining < 0 ? 'Over' : 'Left'}</dt>
            <dd data-over={day.remaining !== null && day.remaining < 0 ? 'true' : undefined}>
              {day.remaining === null ? '—' : kcal(Math.abs(day.remaining))}
            </dd>
          </div>
        </dl>
        <ul className={s.meals} aria-label="Calories by meal">
          {day.meals.map((meal) => (
            <li key={meal.meal}>
              <span aria-hidden="true">{MEAL_EMOJI[meal.meal]}</span>
              <span className={s.mealName}>{meal.meal}</span>
              <span className={s.mealBar} aria-hidden="true">
                <i
                  style={{
                    width: `${day.eaten ? Math.round((meal.kcal / Math.max(day.eaten, target ?? 0)) * 100) : 0}%`,
                  }}
                />
              </span>
              <b>{meal.entries ? `${kcal(meal.kcal)} kcal` : '—'}</b>
            </li>
          ))}
        </ul>
      </div>
      {burned ? (
        <p className={s.note}>
          Training burned about <b>{kcal(burned)} kcal</b> this day (estimate from logged sessions)
          · net intake <b>{kcal(day.eaten - burned)} kcal</b>.
        </p>
      ) : null}
      {day.unknown > 0 && (
        <p className={s.note}>
          {day.unknown} {day.unknown === 1 ? 'entry has' : 'entries have'} no calories yet
          {own ? '. Edit it to add an amount, so today’s total is complete.' : '.'}
        </p>
      )}
      <div className={s.week}>
        <BarChart
          caption="Calories (kcal) eaten in the last seven days"
          height={120}
          data={week.map((item) => ({
            key: item.day,
            label: weekday(item.day),
            value: item.kcal,
            detail: `${weekday(item.day)}: ${kcal(item.kcal)} kcal${target ? ` of ${kcal(target)}` : ''}`,
          }))}
        />
        <p className={s.weekFacts}>
          <span>
            7-day average <b>{logged.length ? `${kcal(average)} kcal` : '—'}</b>
          </span>
          {target ? (
            <span>
              <Target size={14} aria-hidden="true" /> On target{' '}
              <b>
                {onTarget}/{logged.length || 0}
              </b>{' '}
              logged days
            </span>
          ) : null}
        </p>
      </div>
      {estimating && canSetTarget && (
        <TargetEstimator
          busy={busy}
          onUse={async (value) => {
            if (await onUseTarget(value)) setEstimating(false);
          }}
        />
      )}
    </section>
  );
}

function TargetEstimator({
  busy,
  onUse,
}: {
  busy: boolean;
  onUse: (calories: number) => Promise<void>;
}) {
  const [sex, setSex] = useState<Sex>('female');
  const [age, setAge] = useState(30);
  const [height, setHeight] = useState(165);
  const [weight, setWeight] = useState(65);
  const [activity, setActivity] = useState<ActivityLevel>('light');
  const [goal, setGoal] = useState<CalorieGoal>('maintain');
  const estimate = estimateDailyCalories({
    sex,
    age,
    heightCm: height,
    weightKg: weight,
    activity,
    goal,
  });
  const number = (value: string, set: (n: number) => void) => set(Number(value) || 0);
  return (
    <div className={s.estimator}>
      <p className={s.estimatorLead}>
        A starting estimate (Mifflin–St Jeor). Your coach or a qualified professional can adjust it;
        nothing is saved until you choose “Use this target”.
      </p>
      <div className={s.fields}>
        <label>
          Sex
          <select value={sex} onChange={(e) => setSex(e.target.value as Sex)}>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <label>
          Age
          <input
            type="number"
            min={16}
            max={90}
            value={age || ''}
            onChange={(e) => number(e.target.value, setAge)}
          />
        </label>
        <label>
          Height (cm)
          <input
            type="number"
            min={120}
            max={230}
            value={height || ''}
            onChange={(e) => number(e.target.value, setHeight)}
          />
        </label>
        <label>
          Weight (kg)
          <input
            type="number"
            min={30}
            max={250}
            value={weight || ''}
            onChange={(e) => number(e.target.value, setWeight)}
          />
        </label>
        <label>
          Activity
          <select value={activity} onChange={(e) => setActivity(e.target.value as ActivityLevel)}>
            {Object.entries(ACTIVITY_FACTORS).map(([id, item]) => (
              <option key={id} value={id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Goal
          <select value={goal} onChange={(e) => setGoal(e.target.value as CalorieGoal)}>
            {Object.entries(GOAL_ADJUST).map(([id, item]) => (
              <option key={id} value={id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={s.estimate} aria-live="polite">
        {estimate ? (
          <>
            <span>
              Suggested daily target <b>{kcal(estimate)} kcal</b>
            </span>
            <button
              type="button"
              className="button dark"
              disabled={busy}
              onClick={() => void onUse(estimate)}
            >
              Use this target
            </button>
          </>
        ) : (
          <span>Enter an age of 16–90, height 120–230 cm and weight 30–250 kg.</span>
        )}
      </div>
    </div>
  );
}
