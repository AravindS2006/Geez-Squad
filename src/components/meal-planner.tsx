'use client';
import { useState } from 'react';
import { AlertCircle, Check, Clock } from 'lucide-react';
import { emptyWeek, mealIdeas, mealShopping, mealSlots, weekDays } from '@/lib/meal-plan';
import { parseFoodText } from '@/lib/food-model';
import {
  MEAL_TEMPLATES,
  applyMealTemplate,
  copyMealDay,
  fillDefaultMealTimes,
  mealAdherence,
  normalizeMealWeek,
  setMealSlotTime,
  sortedTimedSlots,
  weekdayIndexForDate,
  type MealAdherenceSummary,
  type MealApplyScope,
  type MealConfirmationItem,
  type MealCopyTarget,
  type MealPlanSlot,
  type MealWeek,
  type NutritionProfile,
} from '@/lib/nutrition';
import { compareEstimateToTargets, mealPlanDayEstimate } from '@/lib/nutrition-insights';
import type { QuickFood } from '@/lib/nutrition-foods';
import { addDays } from '@/lib/studio-operations';
import s from './meal-planner.module.css';

const shortDate = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

const confirmStamp = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

export function MealPlanner({
  initial,
  date,
  days,
  today,
  minConfirmDate,
  own,
  canPrefill,
  busy,
  confirmations,
  adherence,
  targets,
  save,
  onConfirm,
  onUnconfirm,
  prefill,
}: {
  initial?: MealWeek | null;
  date: string;
  days?: string[];
  today?: string;
  minConfirmDate?: string;
  own: boolean;
  canPrefill?: boolean;
  busy: boolean;
  confirmations?: MealConfirmationItem[];
  adherence?: MealAdherenceSummary;
  targets?: Pick<NutritionProfile, 'calories' | 'protein' | 'waterMl'> | null;
  save: (week: MealWeek) => Promise<boolean>;
  onConfirm?: (payload: { date: string; slot: MealPlanSlot; meal: string }) => Promise<boolean>;
  onUnconfirm?: (payload: { date: string; slot: MealPlanSlot }) => Promise<boolean>;
  prefill: (food: QuickFood) => void;
}) {
  const effectiveDays = days ?? Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
  const effectiveToday = today ?? date;
  const effectiveMinConfirmDate = minConfirmDate ?? addDays(effectiveToday, -366);
  const effectiveCanPrefill = canPrefill ?? own;
  const selectedWeekday = weekdayIndexForDate(date);
  const [day, selectDay] = useState(selectedWeekday);
  const [week, setWeek] = useState<MealWeek>(() => normalizeMealWeek(initial ?? emptyWeek()));
  const [veg, setVeg] = useState(true);
  const [templateId, setTemplateId] = useState<string>(MEAL_TEMPLATES[0]!.id);
  const [templateScope, setTemplateScope] = useState<MealApplyScope>('day');
  const [copyTarget, setCopyTarget] = useState<string>('weekdays');
  const [toolNotice, setToolNotice] = useState('');

  const savedNormalized = normalizeMealWeek(initial ?? emptyWeek());
  const draftNormalized = normalizeMealWeek(week);
  const shopping = mealShopping(draftNormalized);
  const dirty = JSON.stringify(draftNormalized) !== JSON.stringify(savedNormalized);

  const summary = adherence ?? mealAdherence(initial, confirmations ?? [], effectiveDays);
  const [open, setOpen] = useState(() => !own && summary.planned > 0);
  const dayByWeekday = new Map(summary.days.map((row) => [row.weekday, row]));
  const selectedDayAdherence = dayByWeekday.get(day);
  const dayDate = selectedDayAdherence?.date;
  const canConfirmDay =
    !!dayDate && dayDate <= effectiveToday && dayDate >= effectiveMinConfirmDate;

  const availableTemplates = MEAL_TEMPLATES.filter((item) => !veg || item.vegetarian);
  const chosenTemplate =
    availableTemplates.find((item) => item.id === templateId) ?? availableTemplates[0];
  const scheduled = sortedTimedSlots(week[day]);
  const dayEstimate = mealPlanDayEstimate(week[day]);
  const targetComparison = compareEstimateToTargets(dayEstimate, targets);

  const update = (slot: MealPlanSlot, value: string) => {
    setToolNotice('');
    setWeek((current) => current.map((row, i) => (i === day ? { ...row, [slot]: value } : row)));
  };
  const updateTime = (slot: MealPlanSlot, time: string) => {
    setToolNotice('');
    setWeek((current) =>
      current.map((row, i) => (i === day ? setMealSlotTime(row, slot, time) : row)),
    );
  };
  const handleSave = async () => {
    const normalized = normalizeMealWeek(week);
    if (await save(normalized)) {
      setWeek(normalized);
      setToolNotice('');
    }
  };
  const handleApplyTemplate = () => {
    if (!chosenTemplate) return;
    setWeek((current) => applyMealTemplate(current, chosenTemplate, templateScope, day));
    const where =
      templateScope === 'day'
        ? weekDays[day]
        : templateScope === 'weekdays'
          ? 'weekdays (Mon–Fri)'
          : templateScope === 'weekend'
            ? 'weekend (Sat–Sun)'
            : 'all 7 days';
    setToolNotice(`Applied “${chosenTemplate.name}” to ${where}. Save weekly plan to keep it.`);
  };
  const handleCopyDay = () => {
    const target: MealCopyTarget =
      copyTarget === 'weekdays' || copyTarget === 'weekend' || copyTarget === 'week'
        ? copyTarget
        : Number(copyTarget);
    setWeek((current) => copyMealDay(current, day, target));
    const where =
      typeof target === 'number'
        ? weekDays[target]
        : target === 'weekdays'
          ? 'weekdays (Mon–Fri)'
          : target === 'weekend'
            ? 'weekend (Sat–Sun)'
            : 'all 7 days';
    setToolNotice(`Copied ${weekDays[day]} to ${where}. Save weekly plan to keep it.`);
  };
  const handleDefaultTimes = () => {
    setWeek((current) => current.map((row, i) => (i === day ? fillDefaultMealTimes(row) : row)));
    setToolNotice(`Filled empty times for ${weekDays[day]}. Save weekly plan to keep them.`);
  };
  const handleClearDay = () => {
    setWeek((current) =>
      current.map((row, i) =>
        i === day ? { Breakfast: '', Lunch: '', Snack: '', Dinner: '' } : row,
      ),
    );
    setToolNotice(`Cleared ${weekDays[day]} in your draft. Save weekly plan to keep it.`);
  };

  const rangeLabel =
    effectiveDays.length >= 2
      ? `${shortDate(effectiveDays[0]!)}–${shortDate(effectiveDays[effectiveDays.length - 1]!)}`
      : shortDate(date);

  return (
    <details
      id="weekly-meal-plan-section"
      className={s.plan}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span>Weekly meal plan</span>
        <span className={s.summaryBadge} data-has-plan={summary.planned > 0 || undefined}>
          {summary.planned > 0
            ? `${summary.confirmed}/${summary.planned} confirmed (${summary.percent}%)`
            : 'No meals planned'}
        </span>
        {dirty && <span className={s.summaryDirty}>Unsaved changes</span>}
      </summary>
      <p>
        Plan a repeating week with optional meal times. Check ingredients for allergies and adjust
        portions to your needs. Estimates vary with preparation.
      </p>
      <section className={s.adherence} aria-label="Reported meal adherence">
        <div className={s.adherenceHead}>
          <strong>Reported adherence ({rangeLabel})</strong>
          <span>
            {summary.planned > 0
              ? `${summary.confirmed}/${summary.planned} planned meals confirmed (${summary.percent}%)`
              : 'No meals planned yet'}
          </span>
        </div>
        {summary.planned > 0 && (
          <div
            className={s.progress}
            role="progressbar"
            aria-label="Reported meal adherence over seven days"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={summary.percent ?? 0}
          >
            <i style={{ width: `${summary.percent ?? 0}%` }} />
          </div>
        )}
        <p className={s.adherenceNote}>
          Reported by the member. Unconfirmed meals may mean skipped, eaten differently, or not yet
          reported.
        </p>
        {summary.changedAfterConfirm > 0 && (
          <p className={s.adherenceWarn}>
            {summary.changedAfterConfirm}{' '}
            {summary.changedAfterConfirm === 1 ? 'meal changed' : 'meals changed'} since earlier
            confirmation. {own ? 'Review and re-confirm if eaten.' : 'Awaiting member review.'}
          </p>
        )}
      </section>
      <div className={s.days} role="group" aria-label="Day of meal plan">
        {weekDays.map((name, i) => {
          const row = dayByWeekday.get(i);
          const count = row && row.planned > 0 ? `${row.confirmed}/${row.planned}` : '';
          const dateNum = row ? Number(row.date.slice(8)) : '';
          return (
            <button
              key={name}
              type="button"
              aria-label={`${name}${row ? `, ${shortDate(row.date)}` : ''}${
                row && row.planned > 0
                  ? `, ${row.confirmed} of ${row.planned} confirmed`
                  : ', no meals planned'
              }`}
              aria-pressed={day === i}
              onClick={() => selectDay(i)}
            >
              <span>{name.slice(0, 3)}</span>
              <small>{count || dateNum}</small>
            </button>
          );
        })}
      </div>
      <div className={s.toolbar}>
        <h3>
          {weekDays[day]}
          {dayDate && <small>{shortDate(dayDate)}</small>}
        </h3>
        <label>
          <input type="checkbox" checked={veg} onChange={(e) => setVeg(e.target.checked)} />{' '}
          Vegetarian suggestions only
        </label>
      </div>
      {scheduled.length > 0 && (
        <ul className={s.schedule} aria-label={`${weekDays[day]} meal schedule`}>
          {scheduled.map((item) => (
            <li key={item.slot}>
              <Clock size={12} aria-hidden="true" />
              {item.time} {item.slot}
            </li>
          ))}
        </ul>
      )}
      {dayEstimate.plannedCount > 0 && (
        <div className={s.estimateCard} aria-label={`${weekDays[day]} estimated nutrition`}>
          <div className={s.estimateHead}>
            <strong>
              {dayEstimate.estimatedCount > 0
                ? `${weekDays[day]} estimate · ≈ ${dayEstimate.kcal.toLocaleString('en-IN')} kcal`
                : `${weekDays[day]} planned (${dayEstimate.plannedCount} ${dayEstimate.plannedCount === 1 ? 'meal' : 'meals'})`}
            </strong>
            <span>
              {dayEstimate.estimatedCount}/{dayEstimate.plannedCount} meals estimated from known
              foods
            </span>
          </div>
          {dayEstimate.estimatedCount > 0 && (
            <>
              <div className={s.estimatePills}>
                <span>Protein {dayEstimate.protein} g</span>
                <span>Carbs {dayEstimate.carbs} g</span>
                <span>Fat {dayEstimate.fat} g</span>
                <span>Fibre {dayEstimate.fiber} g</span>
              </div>
              {dayEstimate.split && (
                <div className={s.estimateBar} aria-hidden="true">
                  <i data-macro="protein" style={{ width: `${dayEstimate.split.protein}%` }} />
                  <i data-macro="carbs" style={{ width: `${dayEstimate.split.carbs}%` }} />
                  <i data-macro="fat" style={{ width: `${dayEstimate.split.fat}%` }} />
                </div>
              )}
              {targetComparison.hasAny && (
                <div className={s.estimateTargets}>
                  {targetComparison.kcal && (
                    <span className={s.estimateTargetPill}>
                      Energy ≈ {targetComparison.kcal.estimated.toLocaleString('en-IN')} /{' '}
                      {targetComparison.kcal.target.toLocaleString('en-IN')} kcal (
                      {targetComparison.kcal.percent}%)
                    </span>
                  )}
                  {targetComparison.protein && (
                    <span className={s.estimateTargetPill}>
                      Protein ≈ {targetComparison.protein.estimated} /{' '}
                      {targetComparison.protein.target} g ({targetComparison.protein.percent}%)
                    </span>
                  )}
                </div>
              )}
            </>
          )}
          {dayEstimate.hasUnknown && (
            <p className={s.estimateWarn}>
              {dayEstimate.estimatedCount > 0
                ? 'Some custom dishes are not in the food list and are excluded from this estimate.'
                : 'These custom dishes are not in the food list yet, so no estimate is shown.'}
            </p>
          )}
        </div>
      )}
      <details className={s.tools}>
        <summary>Templates & copy day</summary>
        <div className={s.toolRow}>
          <label>
            Template
            <select
              aria-label="Meal template"
              value={chosenTemplate?.id ?? ''}
              disabled={busy || !chosenTemplate}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              {availableTemplates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Apply to
            <select
              aria-label="Apply template to"
              value={templateScope}
              disabled={busy}
              onChange={(e) => setTemplateScope(e.target.value as MealApplyScope)}
            >
              <option value="day">{weekDays[day]} only</option>
              <option value="weekdays">Weekdays (Mon–Fri)</option>
              <option value="weekend">Weekend (Sat–Sun)</option>
              <option value="week">All 7 days</option>
            </select>
          </label>
          <button
            type="button"
            className="button outline"
            disabled={busy || !chosenTemplate}
            onClick={handleApplyTemplate}
          >
            Apply template
          </button>
        </div>
        {chosenTemplate && <p className={s.toolNote}>{chosenTemplate.description}</p>}
        <div className={s.toolRow}>
          <label>
            Copy {weekDays[day]} to
            <select
              aria-label={`Copy ${weekDays[day]} to`}
              value={copyTarget}
              disabled={busy}
              onChange={(e) => setCopyTarget(e.target.value)}
            >
              <option value="weekdays">Weekdays (Mon–Fri)</option>
              <option value="weekend">Weekend (Sat–Sun)</option>
              <option value="week">All 7 days</option>
              {weekDays.map((name, i) =>
                i === day ? null : (
                  <option key={name} value={String(i)}>
                    {name}
                  </option>
                ),
              )}
            </select>
          </label>
          <button type="button" className="button outline" disabled={busy} onClick={handleCopyDay}>
            Copy day
          </button>
          <button
            type="button"
            className="button outline"
            disabled={busy}
            onClick={handleDefaultTimes}
          >
            Set default times
          </button>
          <button
            type="button"
            className="button outline"
            disabled={busy || dayEstimate.plannedCount === 0}
            onClick={handleClearDay}
          >
            Clear {weekDays[day]}
          </button>
        </div>
        <p className={s.toolNote}>
          Template changes stay in your draft until you choose Save weekly plan.
        </p>
      </details>
      {toolNotice && (
        <p className={s.meta} role="status">
          {toolNotice}
        </p>
      )}
      <div className={s.grid}>
        {mealSlots.map((slot) => {
          const line = week[day][slot];
          const time = week[day].times?.[slot] ?? '';
          const parsed = parseFoodText(line);
          const recipe = mealIdeas.find((idea) => idea.line === line);
          const complete = parsed.items.length > 0 && !parsed.unknown.length;
          const { kcal, protein, fiber, carbs, fat } = parsed.total;
          const slotStatus = selectedDayAdherence?.slots[slot];
          const savedLine = slotStatus?.planned ?? '';
          const slotDirty = line.trim() !== savedLine;
          const status = slotStatus?.status ?? 'empty';
          const confirmation = slotStatus?.confirmation ?? null;
          return (
            <article key={slot}>
              <div className={s.cardHead}>
                <strong>{slot}</strong>
                {savedLine && (
                  <span className={s.statusPill} data-status={status}>
                    {status === 'confirmed' && (
                      <>
                        <Check size={12} aria-hidden="true" /> Confirmed
                      </>
                    )}
                    {status === 'planChanged' && (
                      <>
                        <AlertCircle size={12} aria-hidden="true" /> Plan changed
                      </>
                    )}
                    {status === 'pending' && 'Not confirmed'}
                  </span>
                )}
              </div>
              <label>
                Planned meal
                <input
                  value={line}
                  disabled={busy}
                  maxLength={120}
                  aria-label={`${slot} meal`}
                  onChange={(e) => update(slot, e.target.value)}
                  placeholder="Enter foods and amounts"
                />
              </label>
              <div className={s.timeRow}>
                <label>
                  Time (optional)
                  <input
                    type="time"
                    value={time}
                    disabled={busy}
                    aria-label={`${slot} time`}
                    onChange={(e) => updateTime(slot, e.target.value)}
                  />
                </label>
                {time && (
                  <button
                    type="button"
                    className="button outline"
                    disabled={busy}
                    aria-label={`Clear ${slot} time`}
                    onClick={() => updateTime(slot, '')}
                  >
                    Clear time
                  </button>
                )}
              </div>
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
              {savedLine && slotDirty && (
                <p className={s.meta}>Save the weekly plan before confirming this change.</p>
              )}
              {!savedLine && confirmation && (
                <p className={s.meta}>Previously confirmed: {confirmation.meal}</p>
              )}
              {savedLine && !slotDirty && status === 'confirmed' && confirmation && (
                <p className={s.meta}>
                  {own ? 'You confirmed' : 'Member confirmed'} ·{' '}
                  {confirmStamp(confirmation.createdAt)}
                </p>
              )}
              {savedLine && !slotDirty && status === 'planChanged' && confirmation && (
                <p className={s.meta}>
                  Earlier confirmed: {confirmation.meal} ({confirmStamp(confirmation.createdAt)})
                </p>
              )}
              {savedLine && !slotDirty && status === 'pending' && !own && (
                <p className={s.meta}>Not confirmed by the member yet.</p>
              )}
              {savedLine && !slotDirty && own && !canConfirmDay && (
                <p className={s.meta}>Confirmations are available within the last year.</p>
              )}
              <div className={s.actions}>
                {own &&
                  dayDate &&
                  canConfirmDay &&
                  savedLine &&
                  !slotDirty &&
                  onConfirm &&
                  onUnconfirm && (
                    <>
                      {status === 'confirmed' && (
                        <button
                          type="button"
                          className="button outline"
                          aria-pressed="true"
                          disabled={busy}
                          aria-label={`Undo confirmation for ${weekDays[day]} ${slot}`}
                          onClick={() => void onUnconfirm({ date: dayDate, slot })}
                        >
                          <Check size={16} aria-hidden="true" /> Confirmed · Undo
                        </button>
                      )}
                      {status === 'pending' && (
                        <button
                          type="button"
                          className="button dark"
                          aria-pressed="false"
                          disabled={busy}
                          aria-label={`Confirm ${weekDays[day]} ${slot} eaten`}
                          onClick={() => void onConfirm({ date: dayDate, slot, meal: savedLine })}
                        >
                          Confirm eaten
                        </button>
                      )}
                      {status === 'planChanged' && (
                        <>
                          <button
                            type="button"
                            className="button dark"
                            disabled={busy}
                            aria-label={`Re-confirm updated ${weekDays[day]} ${slot}`}
                            onClick={() => void onConfirm({ date: dayDate, slot, meal: savedLine })}
                          >
                            Re-confirm updated
                          </button>
                          <button
                            type="button"
                            className="button outline"
                            disabled={busy}
                            aria-label={`Undo earlier confirmation for ${weekDays[day]} ${slot}`}
                            onClick={() => void onUnconfirm({ date: dayDate, slot })}
                          >
                            Undo earlier
                          </button>
                        </>
                      )}
                    </>
                  )}
                {own && dayDate && canConfirmDay && !savedLine && confirmation && onUnconfirm && (
                  <button
                    type="button"
                    className="button outline"
                    disabled={busy}
                    aria-label={`Remove old confirmation for ${weekDays[day]} ${slot}`}
                    onClick={() => void onUnconfirm({ date: dayDate, slot })}
                  >
                    Remove old confirmation
                  </button>
                )}
                {complete && effectiveCanPrefill && dayDate === date && (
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
              </div>
            </article>
          );
        })}
      </div>
      <details className={s.shopping}>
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
          onClick={() => void handleSave()}
          disabled={!dirty || busy}
        >
          Save weekly plan
        </button>
        <button
          type="button"
          className="button outline"
          disabled={!dirty || busy}
          onClick={() => {
            setWeek(savedNormalized);
            setToolNotice('');
          }}
        >
          Undo changes
        </button>
      </div>
    </details>
  );
}
