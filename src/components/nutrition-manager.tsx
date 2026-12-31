'use client';
import { MealPlanner } from './meal-planner';
import { FoodWriter } from './food-writer';
import { journalEntries } from './coach-logbook';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { WorkspaceData } from '@/lib/types';
import { fetchJson } from '@/lib/client';
import {
  emptyNutritionProfile,
  mealAdherence,
  normalizeMealWeek,
  nutritionTotals,
  nutritionCommandSchema,
  plannedMealForDate,
  type NutritionData,
  type NutritionEntry,
  type NutritionProfile,
} from '@/lib/nutrition';
import {
  buildNutritionInsights,
  dailyMetricSeries,
  formatKcal,
  formatWaterGlasses,
  mealBreakdown,
  recentRepeatableEntries,
  scaleQuickFood,
  summarizeNutritionWindow,
  yesterdayFoodEntries,
  type NutritionInsight,
} from '@/lib/nutrition-insights';
import { addDays, studioToday } from '@/lib/studio-operations';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Eye,
  Flame,
  Info,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  MEAL_EMOJI,
  MEAL_ORDER,
  QUICK_FOODS,
  macroSplit,
  mealForHour,
  type Meal,
  type QuickFood,
} from '@/lib/nutrition-foods';
import { CalorieTracker } from './calorie-tracker';
import { BarChart } from './primitives/bar-chart';
import s from './nutrition-manager.module.css';

type PrefillItem = {
  key: string;
  id: string;
  name: string;
  emoji: string;
  meal: QuickFood['meal'];
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  waterMl?: number;
};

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
const PORTIONS = [0.5, 1, 1.5, 2] as const;
type WeekMetric = 'entries' | 'kcal' | 'protein' | 'waterMl' | 'adherence';
const WEEK_METRICS: { id: WeekMetric; label: string }[] = [
  { id: 'entries', label: 'Entries' },
  { id: 'kcal', label: 'Energy' },
  { id: 'protein', label: 'Protein' },
  { id: 'waterMl', label: 'Water' },
  { id: 'adherence', label: 'Plan adherence' },
];
const blank = (): NutritionData => ({
  profile: { ...emptyNutritionProfile },
  entries: [],
  confirmations: [],
  canEditJournal: true,
});
const weekdayShort = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', {
    weekday: 'short',
    timeZone: 'UTC',
  });
const weekdayDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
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
  const [prefill, setPrefill] = useState<PrefillItem | null>(null);
  // Quick-add foods are shown one meal at a time, starting with the meal of the hour.
  const [foodMeal, setFoodMeal] = useState<QuickFood['meal']>(() => mealForHour(istHour()));
  const [portion, setPortion] = useState<number>(1);
  const [mealFilter, setMealFilter] = useState<'All' | Meal>('All');
  const [weekMetric, setWeekMetric] = useState<WeekMetric>('entries');
  const request = useRef(0),
    // Sample journals are kept per person so a coach never overwrites their own.
    demo = useRef<Record<string, NutritionData>>({}),
    mutation = useRef(false);
  const own = userId === workspace.user.id;
  const selectedClientName =
    workspace.clients.find((client) => client.id === userId)?.name ?? 'Member';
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
    setMealFilter('All');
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
  async function save(command: unknown, customNotice?: string) {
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
        const next: NutritionData = {
          ...base,
          entries: [...base.entries],
          confirmations: [...(base.confirmations ?? [])],
          profile: { ...base.profile },
        };
        const demoDays = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
        const demoToday = studioToday();
        const demoMin = addDays(demoToday, -366);
        if (c.action === 'entry')
          next.entries = [c.entry, ...next.entries.filter((e) => e.id !== c.entry.id)];
        if (c.action === 'remove') next.entries = next.entries.filter((e) => e.id !== c.id);
        if (c.action === 'mealPlan') next.profile.weeklyMeals = normalizeMealWeek(c.week);
        if (c.action === 'confirmMeal') {
          if (!own) throw new Error('Only the member can confirm their planned meals.');
          if (c.date > demoToday || c.date < demoMin)
            throw new Error('Confirm a date within the last year.');
          const planned = plannedMealForDate(next.profile.weeklyMeals, c.date, c.slot);
          if (!planned) throw new Error('No meal is planned for this slot.');
          if (planned !== c.meal)
            throw new Error('This meal plan changed. Refresh before confirming.');
          const existing = next.confirmations?.find(
            (item) => item.date === c.date && item.slot === c.slot,
          );
          next.confirmations = [
            {
              id: existing?.id ?? crypto.randomUUID(),
              date: c.date,
              slot: c.slot,
              meal: planned,
              createdAt: existing?.createdAt ?? new Date().toISOString(),
            },
            ...(next.confirmations ?? []).filter(
              (item) => !(item.date === c.date && item.slot === c.slot),
            ),
          ];
        }
        if (c.action === 'unconfirmMeal') {
          if (!own) throw new Error('Only the member can change their meal confirmations.');
          next.confirmations = (next.confirmations ?? []).filter(
            (item) => !(item.date === c.date && item.slot === c.slot),
          );
        }
        if (c.action === 'sharing') next.profile.shareWithCoach = c.shareWithCoach;
        if (c.action === 'targets') next.profile = { ...next.profile, ...c.profile };
        next.adherence = mealAdherence(
          next.profile.weeklyMeals,
          next.confirmations ?? [],
          demoDays,
        );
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
        const message =
          customNotice ??
          (c.action === 'confirmMeal'
            ? workspace.demo
              ? 'Sample meal confirmation recorded for this visit.'
              : 'Meal confirmation saved.'
            : c.action === 'unconfirmMeal'
              ? workspace.demo
                ? 'Sample meal confirmation removed for this visit.'
                : 'Meal confirmation removed.'
              : workspace.demo
                ? 'Sample journal updated for this visit.'
                : 'Nutrition journal saved.');
        setNotice(message);
        if (c.action === 'entry' || c.action === 'remove') setEditing(null);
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
  function quickLogFood(food: QuickFood) {
    const description = portion === 1 ? food.name : `${food.name} (${portion}×)`;
    void save(
      {
        action: 'entry',
        entry: {
          id: crypto.randomUUID(),
          date,
          meal: food.meal,
          description,
          calories: food.calories,
          protein: food.protein,
          carbs: food.carbs,
          fat: food.fat,
          waterMl: food.waterMl ?? 0,
        },
      },
      workspace.demo ? `Added ${description} to sample journal.` : `Logged ${description}.`,
    );
  }
  function quickLogRepeat(entry: NutritionEntry) {
    void save(
      {
        action: 'entry',
        entry: {
          id: crypto.randomUUID(),
          date,
          meal: entry.meal,
          description: entry.description,
          calories: entry.calories,
          protein: entry.protein,
          carbs: entry.carbs,
          fat: entry.fat,
          waterMl: entry.waterMl,
        },
      },
      workspace.demo
        ? `Repeated ${entry.description} in sample journal.`
        : `Logged ${entry.description} again.`,
    );
  }
  function prefillFromEntry(entry: NutritionEntry) {
    if (entry.meal === 'Water') return;
    setPrefill({
      id: entry.id,
      key: crypto.randomUUID(),
      name: entry.description,
      emoji: MEAL_EMOJI[entry.meal as Meal] ?? '🍽️',
      meal: entry.meal,
      calories: entry.calories,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
      waterMl: entry.waterMl || undefined,
    });
    requestAnimationFrame(() => document.getElementById('journal-entry-description')?.focus());
  }
  async function repeatYesterday(items: NutritionEntry[]) {
    if (!items.length) return;
    let added = 0;
    for (const item of items) {
      const ok = await save({
        action: 'entry',
        entry: {
          id: crypto.randomUUID(),
          date,
          meal: item.meal,
          description: item.description,
          calories: item.calories,
          protein: item.protein,
          carbs: item.carbs,
          fat: item.fat,
          waterMl: item.waterMl,
        },
      });
      if (!ok) break;
      added += 1;
    }
    if (added > 0) {
      setNotice(
        workspace.demo
          ? `Repeated ${added} ${added === 1 ? 'meal' : 'meals'} from yesterday in sample journal.`
          : `Repeated ${added} ${added === 1 ? 'meal' : 'meals'} from yesterday.`,
      );
    }
  }
  function handleInsightAction(action: NutritionInsight['action']) {
    if (action === 'water') {
      addWater(250);
      return;
    }
    if (action === 'journal') {
      const input = document.getElementById('journal-entry-description');
      input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      requestAnimationFrame(() => input?.focus());
      return;
    }
    if (action === 'targets') {
      const input = document.getElementById('nutrition-target-calories');
      input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      requestAnimationFrame(() => input?.focus());
      return;
    }
    if (action === 'meal-plan') {
      const plan = document.getElementById('weekly-meal-plan-section') as HTMLDetailsElement | null;
      if (plan) {
        plan.open = true;
        plan.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  const entries = (data?.entries.filter((e) => e.date === date) ?? []).sort(
    (a, b) => MEAL_ORDER.indexOf(a.meal as Meal) - MEAL_ORDER.indexOf(b.meal as Meal),
  );
  const total = nutritionTotals(entries);
  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
  const today = studioToday();
  const logged = new Set(data?.entries.map((e) => e.date) ?? []);
  const split = macroSplit(total.protein.value, total.carbs.value, total.fat.value);
  const form = editing ?? prefill;
  const activeAdherence = data
    ? (data.adherence ?? mealAdherence(data.profile.weeklyMeals, data.confirmations ?? [], days))
    : null;
  const series = data ? dailyMetricSeries(data.entries, days, activeAdherence) : [];
  const windowSummary = data
    ? summarizeNutritionWindow({
        series,
        profile: data.profile,
        today,
        allEntries: data.entries,
      })
    : null;
  const streak = windowSummary?.activeStreak ?? 0;
  const insights =
    data && windowSummary
      ? buildNutritionInsights({
          own,
          date,
          today,
          dayEntries: entries,
          profile: data.profile,
          summary: windowSummary,
          adherence: activeAdherence,
          burnedKcal: data.burned?.[date] ?? null,
        })
      : [];
  const breakdown = mealBreakdown(entries).filter((row) => row.entries > 0);
  const effectiveMealFilter =
    mealFilter !== 'All' && breakdown.some((row) => row.meal === mealFilter) ? mealFilter : 'All';
  const visibleEntries =
    effectiveMealFilter === 'All'
      ? entries
      : entries.filter((entry) => entry.meal === effectiveMealFilter);
  const yesterdayItems = own && data ? yesterdayFoodEntries(data.entries, date) : [];
  const recentItems = own && data ? recentRepeatableEntries(data.entries, date, 6) : [];
  const yesterdayKcal = yesterdayItems.reduce((sum, item) => sum + (item.calories ?? 0), 0);
  const yesterdayMissing = yesterdayItems.filter((item) => item.calories === null).length;
  const targetsDirty =
    !!data &&
    (draft.calories !== data.profile.calories ||
      draft.protein !== data.profile.protein ||
      draft.waterMl !== data.profile.waterMl ||
      draft.preferences !== data.profile.preferences ||
      draft.guidance !== data.profile.guidance);

  const chartConfig = (() => {
    switch (weekMetric) {
      case 'kcal':
        return {
          caption: 'Logged energy (kcal) over the seven-day window',
          unit: ' kcal',
          data: series.map((point) => ({
            key: point.date,
            label: weekdayShort(point.date),
            value: point.kcal,
            detail:
              point.kcalKnown > 0
                ? `${weekdayDay(point.date)}: ${point.kcal} kcal${point.missingCalories ? ` (${point.missingCalories} missing energy)` : ''}`
                : `${weekdayDay(point.date)}: no energy logged`,
          })),
        };
      case 'protein':
        return {
          caption: 'Logged protein (g) over the seven-day window',
          unit: ' g',
          data: series.map((point) => ({
            key: point.date,
            label: weekdayShort(point.date),
            value: point.protein,
            detail:
              point.proteinKnown > 0
                ? `${weekdayDay(point.date)}: ${point.protein} g protein${point.missingProtein ? ` (${point.missingProtein} missing protein)` : ''}`
                : `${weekdayDay(point.date)}: no protein logged`,
          })),
        };
      case 'waterMl':
        return {
          caption: 'Logged water (ml) over the seven-day window',
          unit: ' ml',
          data: series.map((point) => ({
            key: point.date,
            label: weekdayShort(point.date),
            value: point.waterMl,
            detail: `${weekdayDay(point.date)}: ${point.waterMl} ml water`,
          })),
        };
      case 'adherence':
        return {
          caption: 'Reported meal plan adherence (%) over the seven-day window',
          unit: '%',
          data: series.map((point) => ({
            key: point.date,
            label: weekdayShort(point.date),
            value: point.adherencePercent ?? 0,
            detail:
              point.plannedMeals > 0
                ? `${weekdayDay(point.date)}: ${point.confirmedMeals}/${point.plannedMeals} confirmed (${point.adherencePercent}%)`
                : `${weekdayDay(point.date)}: no meals planned`,
          })),
        };
      default:
        return {
          caption: 'Journal entries logged over the seven-day window',
          unit: '',
          data: series.map((point) => ({
            key: point.date,
            label: weekdayShort(point.date),
            value: point.entries,
            detail: `${weekdayDay(point.date)}: ${point.entries} ${point.entries === 1 ? 'entry' : 'entries'}`,
          })),
        };
    }
  })();

  return (
    <div className={s.workspace}>
      <section className="nutrition-workspace">
        <div className="page-heading">
          <div>
            <span className="eyebrow">{own ? 'EVERYDAY NUTRITION' : 'SHARED MEMBER JOURNAL'}</span>
            <h1>Nutrition</h1>
            <p>
              {own
                ? 'Log what you eat and drink. Set your own targets or review them with your coach.'
                : `Reviewing ${selectedClientName}’s shared journal. Entries are read-only; you can adjust targets, guidance and the weekly meal plan.`}
            </p>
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
              <small>{weekdayShort(day)}</small>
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
            Ask the member to enable nutrition sharing. Only their current authorized coach or
            studio admin can view a shared journal.
          </p>
        )}
        {data && (
          <>
            {own ? (
              <div className={s.sharingRow}>
                <label className={s.sharingLabel}>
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
                <span
                  className={s.privacyPill}
                  data-shared={data.profile.shareWithCoach || undefined}
                >
                  {data.profile.shareWithCoach ? (
                    <>
                      <ShieldCheck size={14} aria-hidden="true" /> Shared with coach & admins
                    </>
                  ) : (
                    <>
                      <Lock size={14} aria-hidden="true" /> Private to you
                    </>
                  )}
                </span>
              </div>
            ) : (
              <div className={s.roleBanner} role="region" aria-label="Coach review context">
                <div className={s.roleBannerText}>
                  <strong>
                    <Eye size={15} aria-hidden="true" /> {selectedClientName} · shared nutrition
                    journal
                  </strong>
                  <span>
                    Member entries are read-only here. Missing values remain unknown and are never
                    estimated.
                    {windowSummary && windowSummary.coachEntries > 0
                      ? ` ${windowSummary.coachEntries} ${windowSummary.coachEntries === 1 ? 'entry' : 'entries'} logged by a coach in this 7-day window.`
                      : ''}
                  </span>
                </div>
                <span className={s.roleBadge}>Shared by member</span>
              </div>
            )}

            <section className={s.insights} aria-label="Nutrition insights">
              <div className={s.insightsHead}>
                <h2>
                  <Sparkles size={18} aria-hidden="true" />{' '}
                  {own ? 'Today’s insights' : 'Coaching snapshot'}
                </h2>
                <span>Based only on explicitly logged entries and plan confirmations</span>
              </div>
              {insights.length > 0 ? (
                <div className={s.insightsGrid}>
                  {insights.map((item) => (
                    <article key={item.id} className={s.insightCard} data-tone={item.tone}>
                      <div className={s.insightTop}>
                        <span className={s.insightTitle}>
                          {item.tone === 'good' && <CheckCircle2 size={15} aria-hidden="true" />}
                          {item.tone === 'warn' && <AlertTriangle size={15} aria-hidden="true" />}
                          {item.tone === 'info' && <Info size={15} aria-hidden="true" />}
                          {item.title}
                        </span>
                        {item.metric && <span className={s.insightMetric}>{item.metric}</span>}
                      </div>
                      <p className={s.insightDetail}>{item.detail}</p>
                      {item.action && item.actionLabel && (
                        <button
                          type="button"
                          className={s.insightAction}
                          disabled={busy}
                          onClick={() => handleInsightAction(item.action)}
                        >
                          {item.action === 'water' && <Droplets size={14} aria-hidden="true" />}
                          {item.actionLabel}
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <p className={s.insightsEmpty}>
                  {own
                    ? 'Log your first meal or water entry, or add optional targets, to see pacing and consistency insights here.'
                    : 'No entries logged in this seven-day window yet. Once the member logs meals or confirms a plan, insights will appear here.'}
                </p>
              )}
            </section>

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
                <small className={s.waterMeta}>
                  {total.waterMl > 0 ? `≈ ${formatWaterGlasses(total.waterMl)} · ` : ''}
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
              days={days}
              today={today}
              minConfirmDate={addDays(today, -366)}
              busy={busy}
              own={own}
              canPrefill={own && !editing}
              initial={data.profile.weeklyMeals}
              confirmations={data.confirmations}
              adherence={activeAdherence ?? undefined}
              targets={{
                calories: data.profile.calories,
                protein: data.profile.protein,
                waterMl: data.profile.waterMl,
              }}
              save={(week) => save({ action: 'mealPlan', userId, week })}
              onConfirm={({ date: confirmDate, slot, meal }) =>
                save({ action: 'confirmMeal', date: confirmDate, slot, meal })
              }
              onUnconfirm={({ date: confirmDate, slot }) =>
                save({ action: 'unconfirmMeal', date: confirmDate, slot })
              }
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
                {breakdown.length >= 2 && (
                  <div className={s.mealFilters} role="group" aria-label="Filter entries by meal">
                    <button
                      type="button"
                      className={s.mealFilterBtn}
                      aria-pressed={effectiveMealFilter === 'All'}
                      onClick={() => setMealFilter('All')}
                    >
                      All <small>{entries.length}</small>
                    </button>
                    {breakdown.map((row) => (
                      <button
                        key={row.meal}
                        type="button"
                        className={s.mealFilterBtn}
                        aria-pressed={effectiveMealFilter === row.meal}
                        data-incomplete={row.missingCalories > 0 ? 'true' : undefined}
                        onClick={() => setMealFilter(row.meal)}
                      >
                        <span aria-hidden="true">{MEAL_EMOJI[row.meal]}</span> {row.meal}{' '}
                        <small>
                          {row.meal === 'Water'
                            ? `${row.waterMl} ml`
                            : row.kcal > 0
                              ? `${row.kcal} kcal`
                              : `${row.entries}`}
                        </small>
                      </button>
                    ))}
                  </div>
                )}
                {visibleEntries.length ? (
                  <ul className="nutrition-entry-list">
                    {visibleEntries.map((e) => (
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
                          <div className={s.entryActions}>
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
                {own && !editing && (yesterdayItems.length > 0 || recentItems.length > 0) && (
                  <div className={s.repeatPanel} aria-label="Repeat recent meals">
                    <div className={s.repeatHead}>
                      <h3>
                        <RotateCcw size={16} aria-hidden="true" /> Quick repeat
                      </h3>
                      {yesterdayItems.length > 0 && (
                        <button
                          type="button"
                          className={s.repeatButton}
                          disabled={busy}
                          onClick={() => void repeatYesterday(yesterdayItems)}
                        >
                          <RotateCcw size={14} aria-hidden="true" /> Repeat yesterday (
                          {yesterdayItems.length}
                          {yesterdayKcal > 0 ? ` · ${yesterdayKcal} kcal` : ''}
                          {yesterdayMissing > 0 ? `, ${yesterdayMissing} missing kcal` : ''})
                        </button>
                      )}
                    </div>
                    {recentItems.length > 0 && (
                      <ul className={s.repeatList} aria-label="Recent meals from this week">
                        {recentItems.map((item) => (
                          <li key={item.id} className={s.repeatItem}>
                            <button
                              type="button"
                              className={s.repeatPrefill}
                              disabled={busy}
                              onClick={() => prefillFromEntry(item)}
                            >
                              <strong>{item.description}</strong>
                              <small>
                                {item.meal}
                                {item.calories !== null ? ` · ${item.calories} kcal` : ' · no kcal'}
                                {item.protein !== null ? ` · ${item.protein} g P` : ''}
                              </small>
                            </button>
                            <button
                              type="button"
                              className={s.quickAddLog}
                              disabled={busy}
                              aria-label={`Log ${item.description} again`}
                              onClick={() => quickLogRepeat(item)}
                            >
                              <Plus size={14} aria-hidden="true" /> Log
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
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
                    <p>
                      Approximate values for a typical serving. Select to review &amp; adjust, or
                      use Log to save right away.
                    </p>
                    <div className={s.portionRow}>
                      <span className={s.portionLabel}>Portion</span>
                      <div
                        className={s.portionGroup}
                        role="group"
                        aria-label="Quick add portion multiplier"
                      >
                        {PORTIONS.map((mult) => (
                          <button
                            key={mult}
                            type="button"
                            className={s.portionBtn}
                            aria-pressed={portion === mult}
                            onClick={() => setPortion(mult)}
                          >
                            {mult}×
                          </button>
                        ))}
                      </div>
                    </div>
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
                      {QUICK_FOODS.filter((food) => food.meal === foodMeal).map((baseFood) => {
                        const food = scaleQuickFood(baseFood, portion);
                        return (
                          <li key={food.id}>
                            <div className={s.quickItemWrap}>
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
                              <button
                                type="button"
                                className={s.quickAddLog}
                                disabled={busy}
                                aria-label={`Quick log ${food.name}${portion !== 1 ? ` (${portion}×)` : ''}`}
                                onClick={() => quickLogFood(food)}
                              >
                                <Plus size={14} aria-hidden="true" /> Log
                              </button>
                            </div>
                          </li>
                        );
                      })}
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
                    <div className={s.formActions}>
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
                    </div>
                  </form>
                )}
              </section>
              <aside className="panel nutrition-targets">
                <h2>Targets & guidance</h2>
                <p>
                  Targets are optional, explicitly entered values. Agree them with an appropriately
                  qualified professional.
                </p>
                {targetsDirty && <span className={s.dirtyBadge}>Unsaved target changes</span>}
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
                        id={key === 'calories' ? 'nutrition-target-calories' : undefined}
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
              <div className={s.weekHead}>
                <h2>Seven-day journal consistency</h2>
                {streak > 0 && (
                  <p className="nutrition-streak">
                    <Flame size={16} aria-hidden="true" /> {streak}-day logging streak. Keep it
                    going!
                  </p>
                )}
              </div>
              {windowSummary && (
                <div className={s.kpiGrid} aria-label="Seven-day nutrition averages">
                  <div className={s.kpiCard}>
                    <span>Days logged</span>
                    <strong>
                      {windowSummary.loggedDays}/{windowSummary.totalDays}
                    </strong>
                    <small>
                      {windowSummary.totalEntries}{' '}
                      {windowSummary.totalEntries === 1 ? 'entry' : 'entries'} total
                    </small>
                  </div>
                  <div className={s.kpiCard}>
                    <span>Avg energy</span>
                    <strong>
                      {windowSummary.avgKcal !== null
                        ? formatKcal(windowSummary.avgKcal)
                        : 'Not entered'}
                    </strong>
                    <small>
                      {data.profile.calories
                        ? `${windowSummary.daysOnCalorieTarget}d on target · logged days only`
                        : 'Across days with energy logged'}
                    </small>
                  </div>
                  <div className={s.kpiCard}>
                    <span>Avg protein</span>
                    <strong>
                      {windowSummary.avgProtein !== null
                        ? `${windowSummary.avgProtein} g`
                        : 'Not entered'}
                    </strong>
                    <small>
                      {data.profile.protein
                        ? `${windowSummary.daysOnProteinTarget}d hit target · logged days only`
                        : 'Across days with protein logged'}
                    </small>
                  </div>
                  <div className={s.kpiCard}>
                    <span>Avg water</span>
                    <strong>
                      {windowSummary.avgWaterMl !== null
                        ? `${windowSummary.avgWaterMl.toLocaleString('en-IN')} ml`
                        : 'Not entered'}
                    </strong>
                    <small>
                      {data.profile.waterMl
                        ? `${windowSummary.daysOnWaterTarget}d hit target · logged days only`
                        : windowSummary.avgWaterMl !== null
                          ? `≈ ${formatWaterGlasses(windowSummary.avgWaterMl)} / logged day`
                          : 'Across days with water logged'}
                    </small>
                  </div>
                </div>
              )}
              <div className={s.metricTabs} role="group" aria-label="Seven-day trend metric">
                {WEEK_METRICS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={s.metricTab}
                    aria-pressed={weekMetric === item.id}
                    onClick={() => setWeekMetric(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className={s.chartWrap}>
                <BarChart
                  caption={chartConfig.caption}
                  unit={chartConfig.unit}
                  height={128}
                  data={chartConfig.data}
                />
              </div>
              <div className={s.weekGrid} role="group" aria-label="Jump to day in seven-day window">
                {series.map((point) => {
                  const isHit =
                    (weekMetric === 'kcal' &&
                      data.profile.calories !== null &&
                      data.profile.calories > 0 &&
                      point.kcalKnown > 0 &&
                      point.kcal >= data.profile.calories * 0.9 &&
                      point.kcal <= data.profile.calories * 1.05) ||
                    (weekMetric === 'protein' &&
                      data.profile.protein !== null &&
                      data.profile.protein > 0 &&
                      point.proteinKnown > 0 &&
                      point.protein >= data.profile.protein) ||
                    (weekMetric === 'waterMl' &&
                      data.profile.waterMl !== null &&
                      data.profile.waterMl > 0 &&
                      point.waterMl >= data.profile.waterMl) ||
                    (weekMetric === 'adherence' &&
                      point.plannedMeals > 0 &&
                      point.adherencePercent === 100);
                  const displayValue =
                    weekMetric === 'kcal'
                      ? point.kcalKnown > 0
                        ? `${point.kcal}`
                        : '–'
                      : weekMetric === 'protein'
                        ? point.proteinKnown > 0
                          ? `${point.protein}`
                          : '–'
                        : weekMetric === 'waterMl'
                          ? point.waterMl > 0
                            ? `${point.waterMl}`
                            : '–'
                          : weekMetric === 'adherence'
                            ? point.plannedMeals > 0
                              ? `${point.adherencePercent}%`
                              : '–'
                            : `${point.entries}`;
                  const displaySub =
                    weekMetric === 'kcal'
                      ? point.kcalKnown > 0
                        ? point.missingCalories > 0
                          ? 'kcal*'
                          : 'kcal'
                        : 'no kcal'
                      : weekMetric === 'protein'
                        ? point.proteinKnown > 0
                          ? 'g'
                          : 'no g'
                        : weekMetric === 'waterMl'
                          ? 'ml'
                          : weekMetric === 'adherence'
                            ? point.plannedMeals > 0
                              ? `${point.confirmedMeals}/${point.plannedMeals}`
                              : 'no plan'
                            : point.entries === 1
                              ? 'entry'
                              : 'entries';
                  return (
                    <button
                      key={point.date}
                      type="button"
                      className={s.weekDayBtn}
                      aria-pressed={point.date === date}
                      data-hit={isHit ? 'true' : undefined}
                      disabled={busy}
                      onClick={() => setDate(point.date)}
                    >
                      <span>{weekdayDay(point.date)}</span>
                      <strong>{displayValue}</strong>
                      <small>{displaySub}</small>
                    </button>
                  );
                })}
              </div>
              {windowSummary && windowSummary.incompleteFoodEntries > 0 && (
                <p className={s.coachNote}>
                  * {windowSummary.incompleteFoodEntries}{' '}
                  {windowSummary.incompleteFoodEntries === 1 ? 'food entry is' : 'food entries are'}{' '}
                  missing energy values in this window. Averages only include days with entered
                  values.
                </p>
              )}
              {windowSummary && windowSummary.coachEntries > 0 && (
                <p className={s.coachNote}>
                  Includes {windowSummary.coachEntries}{' '}
                  {windowSummary.coachEntries === 1 ? 'entry' : 'entries'} logged by a coach.
                </p>
              )}
            </section>
          </>
        )}
      </section>
    </div>
  );
}
