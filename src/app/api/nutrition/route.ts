import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, requireUser, readJson, rateLimit, safeError } from '@/lib/security';
import {
  nutritionCommandSchema,
  emptyNutritionProfile,
  mealAdherence,
  mealPlanSlotSchema,
  normalizeMealWeek,
  parseStoredMealWeek,
  plannedMealForDate,
  type MealConfirmationItem,
} from '@/lib/nutrition';
import { requireNutritionAccess } from '@/lib/nutrition-access';
import { addDays, studioToday } from '@/lib/studio-operations';
import { loadBurned } from '@/lib/energy-server';
const noStore = { 'Cache-Control': 'private, no-store' };
async function get(request: Request) {
  try {
    const actor = await requireUser();
    const params = new URL(request.url).searchParams;
    const userId = params.get('userId') || actor.id;
    const date = params.get('date') || studioToday();
    if (
      userId.length > 100 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw new ApiError(400, 'Choose a valid journal date.');
    const from = addDays(date, -6);
    const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
    return await db.$transaction(async (tx) => {
      await requireNutritionAccess(actor.id, userId, tx);
      const [profile, entries, burned, rawConfirmations] = await Promise.all([
        tx.nutritionProfile.findUnique({ where: { userId } }),
        tx.nutritionEntry.findMany({
          where: { userId, date: { gte: from, lte: date } },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          take: 701,
        }),
        loadBurned(tx, userId, from, date),
        tx.mealConfirmation.findMany({
          where: { userId, date: { gte: from, lte: date } },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          select: { id: true, date: true, slot: true, meal: true, createdAt: true },
          take: 28,
        }),
      ]);
      const weeklyMeals = parseStoredMealWeek(profile?.weeklyMeals);
      const confirmations: MealConfirmationItem[] = rawConfirmations.flatMap((row) => {
        const slot = mealPlanSlotSchema.safeParse(row.slot);
        return slot.success
          ? [
              {
                id: row.id,
                date: row.date,
                slot: slot.data,
                meal: row.meal,
                createdAt: row.createdAt.toISOString(),
              },
            ]
          : [];
      });
      return NextResponse.json(
        {
          profile: profile ? { ...profile, weeklyMeals } : emptyNutritionProfile,
          entries: entries.map(({ loggedById, ...entry }) => ({ ...entry, byCoach: !!loggedById })),
          confirmations,
          adherence: mealAdherence(weeklyMeals, confirmations, days),
          burned,
          photoEnabled: actor.id === userId && !!process.env.GEEZ_MEAL_PHOTO_KEY,
          canEditJournal: actor.id === userId,
        },
        { headers: noStore },
      );
    });
  } catch (e) {
    return safeError(e);
  }
}
async function post(request: Request) {
  try {
    const actor = await requireUser();
    const c = nutritionCommandSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'nutrition', 60);
    const today = studioToday();
    const minDate = addDays(today, -366);
    await db.$transaction(
      async (tx) => {
        const userId = c.action === 'targets' || c.action === 'mealPlan' ? c.userId : actor.id;
        await requireNutritionAccess(actor.id, userId, tx);
        if (c.action === 'entry') {
          if (c.entry.date > today || c.entry.date < minDate)
            throw new ApiError(400, 'Log a date within the last year.');
          const existing = await tx.nutritionEntry.findUnique({ where: { id: c.entry.id } });
          if (existing && existing.userId !== actor.id)
            throw new ApiError(404, 'Entry unavailable.');
          if (
            (!existing || existing.date !== c.entry.date) &&
            (await tx.nutritionEntry.count({ where: { userId, date: c.entry.date } })) >= 100
          )
            throw new ApiError(409, 'Daily journal limit reached.');
          await tx.nutritionEntry.upsert({
            where: { id: c.entry.id },
            create: { ...c.entry, userId },
            update: c.entry,
          });
        } else if (c.action === 'remove') {
          await tx.nutritionEntry.deleteMany({ where: { id: c.id, userId } });
        } else if (c.action === 'confirmMeal') {
          if (c.date > today || c.date < minDate)
            throw new ApiError(400, 'Confirm a date within the last year.');
          const profile = await tx.nutritionProfile.findUnique({ where: { userId } });
          const planned = plannedMealForDate(
            parseStoredMealWeek(profile?.weeklyMeals),
            c.date,
            c.slot,
          );
          if (!planned) throw new ApiError(400, 'No meal is planned for this slot.');
          if (planned !== c.meal)
            throw new ApiError(409, 'This meal plan changed. Refresh before confirming.');
          await tx.mealConfirmation.upsert({
            where: { userId_date_slot: { userId, date: c.date, slot: c.slot } },
            create: { userId, date: c.date, slot: c.slot, meal: planned },
            update: { meal: planned },
          });
        } else if (c.action === 'unconfirmMeal') {
          if (c.date > today || c.date < minDate)
            throw new ApiError(400, 'Confirm a date within the last year.');
          await tx.mealConfirmation.deleteMany({ where: { userId, date: c.date, slot: c.slot } });
        } else if (c.action === 'mealPlan') {
          const normalized = normalizeMealWeek(c.week);
          await tx.nutritionProfile.upsert({
            where: { userId },
            create: { userId, updatedById: actor.id, weeklyMeals: normalized },
            update: { weeklyMeals: normalized, updatedById: actor.id },
          });
        } else if (c.action === 'sharing') {
          await tx.nutritionProfile.upsert({
            where: { userId },
            create: { userId, updatedById: actor.id, shareWithCoach: c.shareWithCoach },
            update: { shareWithCoach: c.shareWithCoach, updatedById: actor.id },
          });
        } else {
          await tx.nutritionProfile.upsert({
            where: { userId },
            create: { userId, updatedById: actor.id, ...c.profile },
            update: { ...c.profile, updatedById: actor.id },
          });
        }
        await tx.auditEvent.create({
          data: { actorId: actor.id, targetId: userId, action: `nutrition.${c.action}` },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return safeError(e);
  }
}
export const GET = loggedRoute('/api/nutrition', get);
export const POST = loggedRoute('/api/nutrition', post);
