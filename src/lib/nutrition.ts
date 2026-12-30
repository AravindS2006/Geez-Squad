import { z } from 'zod';
const optionalNumber = (max: number) => z.number().finite().min(0).max(max).nullable();
export const nutritionProfileSchema = z.object({
  calories: optionalNumber(20000).refine((n) => n === null || Number.isInteger(n)),
  protein: optionalNumber(1000),
  waterMl: optionalNumber(20000).refine((n) => n === null || Number.isInteger(n)),
  preferences: z.string().trim().max(1000),
  guidance: z.string().trim().max(2000),
});
export const nutritionEntrySchema = z.object({
  id: z.uuid(),
  date: z.iso.date(),
  meal: z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Water']),
  description: z.string().trim().min(1).max(500),
  calories: optionalNumber(20000).refine((n) => n === null || Number.isInteger(n)),
  protein: optionalNumber(1000),
  carbs: optionalNumber(2000),
  fat: optionalNumber(1000),
  waterMl: z.number().int().min(0).max(20000),
});
const mealText = z.string().trim().max(120);
export const MEAL_PLAN_SLOTS = ['Breakfast', 'Lunch', 'Snack', 'Dinner'] as const;
export type MealPlanSlot = (typeof MEAL_PLAN_SLOTS)[number];
export const mealPlanSlotSchema = z.enum(MEAL_PLAN_SLOTS);
export const DEFAULT_MEAL_TIMES: Record<MealPlanSlot, string> = {
  Breakfast: '08:00',
  Lunch: '13:00',
  Snack: '16:30',
  Dinner: '20:00',
};
export const mealTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a valid 24-hour time (HH:MM).');
export const mealTimesSchema = z
  .object({
    Breakfast: mealTimeSchema.optional(),
    Lunch: mealTimeSchema.optional(),
    Snack: mealTimeSchema.optional(),
    Dinner: mealTimeSchema.optional(),
  })
  .strict();
export type MealTimes = z.infer<typeof mealTimesSchema>;
export const mealDaySchema = z.object({
  Breakfast: mealText,
  Lunch: mealText,
  Snack: mealText,
  Dinner: mealText,
  times: mealTimesSchema.optional(),
});
export const mealWeekSchema = z.array(mealDaySchema).length(7);
export type MealDay = z.infer<typeof mealDaySchema>;
export type MealWeek = z.infer<typeof mealWeekSchema>;
export type MealConfirmationItem = {
  id: string;
  date: string;
  slot: MealPlanSlot;
  meal: string;
  createdAt: string;
};
export type MealSlotStatus = 'empty' | 'pending' | 'confirmed' | 'planChanged';
export type MealSlotAdherence = {
  planned: string;
  time: string | null;
  status: MealSlotStatus;
  confirmation: MealConfirmationItem | null;
};
export type MealDayAdherence = {
  date: string;
  weekday: number;
  planned: number;
  confirmed: number;
  changedAfterConfirm: number;
  slots: Record<MealPlanSlot, MealSlotAdherence>;
};
export type MealAdherenceSummary = {
  planned: number;
  confirmed: number;
  changedAfterConfirm: number;
  percent: number | null;
  days: MealDayAdherence[];
};
export type MealApplyScope = 'day' | 'weekdays' | 'weekend' | 'week';
export type MealCopyTarget = 'weekdays' | 'weekend' | 'week' | number;
export type MealTemplate = {
  id: string;
  name: string;
  description: string;
  vegetarian: boolean;
  meals: Record<MealPlanSlot, string>;
  times: MealTimes;
};
export const MEAL_TEMPLATES: readonly MealTemplate[] = [
  {
    id: 'veg-balanced',
    name: 'Vegetarian balanced',
    description: 'Fermented tiffin, sambar rice, sundal and chapati with paneer.',
    vegetarian: true,
    meals: {
      Breakfast: '2 idli, 1 cup sambar',
      Lunch: '1 cup rice, 1 cup sambar, 1 cup poriyal',
      Snack: '1 cup sundal',
      Dinner: '2 chapati, 100 g paneer',
    },
    times: { ...DEFAULT_MEAL_TIMES },
  },
  {
    id: 'veg-light',
    name: 'Vegetarian light tiffin',
    description: 'Dosa, curd rice with chana, banana curd and rasam rice.',
    vegetarian: true,
    meals: {
      Breakfast: '1 dosa, 1 cup sambar',
      Lunch: '1 cup curd rice, 1 cup chana',
      Snack: '1 banana, 1 cup curd',
      Dinner: '1 cup rice, 1 cup rasam, 1 cup poriyal',
    },
    times: { Breakfast: '08:30', Lunch: '13:30', Snack: '17:00', Dinner: '20:00' },
  },
  {
    id: 'nonveg-protein',
    name: 'Higher-protein non-veg',
    description: 'Eggs with upma, fish curry lunch, boiled eggs and chicken curry dinner.',
    vegetarian: false,
    meals: {
      Breakfast: '1 cup upma, 2 boiled eggs',
      Lunch: '1 cup rice, 1 cup fish curry',
      Snack: '2 boiled eggs',
      Dinner: '2 chapati, 1 cup chicken curry',
    },
    times: { ...DEFAULT_MEAL_TIMES },
  },
  {
    id: 'mixed-everyday',
    name: 'Everyday mixed',
    description: 'Idli breakfast, fish curry lunch, fruit curd snack and paneer dinner.',
    vegetarian: false,
    meals: {
      Breakfast: '2 idli, 1 cup sambar',
      Lunch: '1 cup rice, 1 cup fish curry',
      Snack: '1 banana, 1 cup curd',
      Dinner: '2 chapati, 100 g paneer',
    },
    times: { ...DEFAULT_MEAL_TIMES },
  },
];
export const nutritionCommandSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('mealPlan'),
    userId: z.string().min(1).max(100),
    week: mealWeekSchema,
  }),
  z
    .object({
      action: z.literal('confirmMeal'),
      date: z.iso.date(),
      slot: mealPlanSlotSchema,
      meal: z.string().trim().min(1).max(120),
    })
    .strict(),
  z
    .object({
      action: z.literal('unconfirmMeal'),
      date: z.iso.date(),
      slot: mealPlanSlotSchema,
    })
    .strict(),
  z.object({ action: z.literal('entry'), entry: nutritionEntrySchema }),
  z.object({ action: z.literal('remove'), id: z.uuid() }),
  z.object({ action: z.literal('sharing'), shareWithCoach: z.boolean() }),
  z.object({
    action: z.literal('targets'),
    userId: z.string().min(1).max(100),
    profile: nutritionProfileSchema,
  }),
]);
export type NutritionProfile = z.infer<typeof nutritionProfileSchema> & {
  weeklyMeals?: MealWeek | null;
  shareWithCoach: boolean;
  updatedAt?: string;
  updatedById?: string;
};
export type NutritionEntry = z.infer<typeof nutritionEntrySchema>;
export type NutritionData = {
  profile: NutritionProfile;
  /** `byCoach`: the coach logged it from the coach logbook. */
  entries: (NutritionEntry & { byCoach?: boolean })[];
  /** Explicit member-reported confirmations for the seven-day window. */
  confirmations?: MealConfirmationItem[];
  /** Reported adherence derived from the active weekly plan and confirmations. */
  adherence?: MealAdherenceSummary;
  /** Estimated kcal burned in training per day (logbook sessions and saved sets). */
  burned?: Record<string, number>;
  photoEnabled?: boolean;
  canEditJournal: boolean;
};
export const emptyNutritionProfile: NutritionProfile = {
  shareWithCoach: false,
  calories: null,
  protein: null,
  waterMl: null,
  preferences: '',
  guidance: '',
};
export function nutritionTotals(entries: NutritionEntry[]) {
  const total = (key: 'calories' | 'protein' | 'carbs' | 'fat') => {
    const values = entries.map((e) => e[key]).filter((v): v is number => v !== null);
    return {
      value: Math.round(values.reduce((sum, n) => sum + n, 0) * 10) / 10,
      known: values.length,
      total: entries.length,
    };
  };
  return {
    calories: total('calories'),
    protein: total('protein'),
    carbs: total('carbs'),
    fat: total('fat'),
    waterMl: entries.reduce((s, e) => s + e.waterMl, 0),
  };
}
/** Monday = 0 ... Sunday = 6 for a YYYY-MM-DD calendar date. */
export function weekdayIndexForDate(date: string): number {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
}
export function parseStoredMealWeek(value: unknown): MealWeek | null {
  const parsed = mealWeekSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
function cleanMealTimes(times?: MealTimes): MealTimes | undefined {
  if (!times) return undefined;
  const cleaned: MealTimes = {};
  for (const slot of MEAL_PLAN_SLOTS) {
    if (times[slot]) cleaned[slot] = times[slot];
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}
export function normalizeMealWeek(week: MealWeek): MealWeek {
  return week.map((day) => {
    const times = cleanMealTimes(day.times);
    const normalized: MealDay = {
      Breakfast: day.Breakfast.trim(),
      Lunch: day.Lunch.trim(),
      Snack: day.Snack.trim(),
      Dinner: day.Dinner.trim(),
    };
    if (times) normalized.times = times;
    return normalized;
  });
}
export function setMealSlotTime(day: MealDay, slot: MealPlanSlot, time: string): MealDay {
  const nextTimes: MealTimes = { ...(day.times ?? {}) };
  if (time.trim() === '') delete nextTimes[slot];
  else nextTimes[slot] = time.trim();
  const times = cleanMealTimes(nextTimes);
  const next: MealDay = {
    Breakfast: day.Breakfast,
    Lunch: day.Lunch,
    Snack: day.Snack,
    Dinner: day.Dinner,
  };
  if (times) next.times = times;
  return next;
}
export function fillDefaultMealTimes(day: MealDay): MealDay {
  const times: MealTimes = {};
  for (const slot of MEAL_PLAN_SLOTS) {
    times[slot] = day.times?.[slot] ?? DEFAULT_MEAL_TIMES[slot];
  }
  return {
    Breakfast: day.Breakfast,
    Lunch: day.Lunch,
    Snack: day.Snack,
    Dinner: day.Dinner,
    times,
  };
}
function targetIndices(scope: MealApplyScope, dayIndex: number): number[] {
  if (scope === 'weekdays') return [0, 1, 2, 3, 4];
  if (scope === 'weekend') return [5, 6];
  if (scope === 'week') return [0, 1, 2, 3, 4, 5, 6];
  return [dayIndex];
}
export function applyMealTemplate(
  week: MealWeek,
  template: MealTemplate,
  scope: MealApplyScope,
  dayIndex: number,
): MealWeek {
  const targets = new Set(targetIndices(scope, dayIndex));
  const times = cleanMealTimes(template.times);
  return week.map((day, index) => {
    if (!targets.has(index)) return day;
    const next: MealDay = { ...template.meals };
    if (times) next.times = { ...times };
    return next;
  });
}
export function copyMealDay(week: MealWeek, sourceIndex: number, target: MealCopyTarget): MealWeek {
  const source = week[sourceIndex];
  if (!source) return week;
  const targets = new Set(
    typeof target === 'number' ? [target] : targetIndices(target, sourceIndex),
  );
  const times = cleanMealTimes(source.times);
  return week.map((day, index) => {
    if (!targets.has(index)) return day;
    const next: MealDay = {
      Breakfast: source.Breakfast,
      Lunch: source.Lunch,
      Snack: source.Snack,
      Dinner: source.Dinner,
    };
    if (times) next.times = { ...times };
    return next;
  });
}
export function plannedMealForDate(
  week: MealWeek | null | undefined,
  date: string,
  slot: MealPlanSlot,
): string {
  if (!week) return '';
  const day = week[weekdayIndexForDate(date)];
  return day ? day[slot].trim() : '';
}
export function sortedTimedSlots(day: MealDay): { slot: MealPlanSlot; time: string }[] {
  return MEAL_PLAN_SLOTS.flatMap((slot, order) => {
    const time = day.times?.[slot];
    return time ? [{ slot, time, order }] : [];
  })
    .sort((a, b) => a.time.localeCompare(b.time) || a.order - b.order)
    .map(({ slot, time }) => ({ slot, time }));
}
/**
 * Computes self-reported adherence across `days` from the active weekly plan and explicit
 * `MealConfirmation` rows. Confirmations whose meal text no longer matches the current plan
 * are reported separately as `planChanged` rather than counted toward the updated meal.
 */
export function mealAdherence(
  week: MealWeek | null | undefined,
  confirmations: MealConfirmationItem[],
  days: string[],
): MealAdherenceSummary {
  const byKey = new Map<string, MealConfirmationItem>();
  for (const item of confirmations) byKey.set(`${item.date}|${item.slot}`, item);
  let plannedTotal = 0;
  let confirmedTotal = 0;
  let changedTotal = 0;
  const dayRows: MealDayAdherence[] = days.map((date) => {
    const weekday = weekdayIndexForDate(date);
    const planDay = week?.[weekday];
    let planned = 0;
    let confirmed = 0;
    let changedAfterConfirm = 0;
    const slots = {} as Record<MealPlanSlot, MealSlotAdherence>;
    for (const slot of MEAL_PLAN_SLOTS) {
      const meal = planDay ? planDay[slot].trim() : '';
      const time = planDay?.times?.[slot] ?? null;
      const confirmation = byKey.get(`${date}|${slot}`) ?? null;
      let status: MealSlotStatus = 'empty';
      if (meal) {
        planned += 1;
        if (!confirmation) status = 'pending';
        else if (confirmation.meal.trim() === meal) {
          status = 'confirmed';
          confirmed += 1;
        } else {
          status = 'planChanged';
          changedAfterConfirm += 1;
        }
      }
      slots[slot] = { planned: meal, time, status, confirmation };
    }
    plannedTotal += planned;
    confirmedTotal += confirmed;
    changedTotal += changedAfterConfirm;
    return { date, weekday, planned, confirmed, changedAfterConfirm, slots };
  });
  return {
    planned: plannedTotal,
    confirmed: confirmedTotal,
    changedAfterConfirm: changedTotal,
    percent: plannedTotal > 0 ? Math.round((confirmedTotal / plannedTotal) * 100) : null,
    days: dayRows,
  };
}
