import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, checkOrigin, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import {
  isDayInQuestMonth,
  isValidQuestMonth,
  mergeQuestProgress,
  parseQuestProgressRecord,
  questMonthWindow,
  questProgressSyncSchema,
  studioDayKey,
  type QuestProgress,
} from '@/lib/quest-participation';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

function rejectForeignUser(params: URLSearchParams, actorId: string) {
  const requestedUserId = params.get('userId');
  if (requestedUserId && requestedUserId !== actorId) {
    throw new ApiError(404, 'Not found.');
  }
}

async function get(request: Request) {
  try {
    const actor = await requireUser();
    const params = new URL(request.url).searchParams;
    rejectForeignUser(params, actor.id);

    const now = new Date();
    const currentMonth = questMonthWindow(now).month;
    const today = studioDayKey(now);
    const rawMonth = params.get('month');
    const month = rawMonth === null || rawMonth === '' ? currentMonth : rawMonth;
    if (!isValidQuestMonth(month)) {
      throw new ApiError(400, 'Choose a valid quest month.');
    }

    const row = await db.questProgress.findUnique({
      where: { userId_month: { userId: actor.id, month } },
      select: { month: true, progress: true, updatedAt: true },
    });

    return NextResponse.json(
      {
        month,
        progress: row ? parseQuestProgressRecord(row.progress, month, null, today) : null,
        updatedAt: row ? row.updatedAt.toISOString() : null,
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return safeError(error);
  }
}

async function put(request: Request) {
  try {
    const actor = await requireUser();
    const body = questProgressSyncSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'quest-progress', 60);

    const now = new Date();
    const currentMonth = questMonthWindow(now).month;
    const today = studioDayKey(now);
    const { month, mode, progress: raw } = body;

    if (month > currentMonth) {
      throw new ApiError(400, 'Cannot save progress for a future month.');
    }
    if (raw.month && raw.month !== month) {
      throw new ApiError(400, 'Quest month does not match.');
    }

    const uniqueDays = new Set<string>();
    for (const day of raw.checkedDays) {
      if (!isDayInQuestMonth(day, month)) {
        throw new ApiError(400, 'All logged days must belong to this quest month.');
      }
      if (day > today) {
        throw new ApiError(400, 'Future days cannot be logged.');
      }
      uniqueDays.add(day);
    }

    let drillsDay = raw.drillsDay;
    let drillsDone = [...new Set(raw.drillsDone)];
    if (mode === 'replace') {
      if (drillsDay !== '' && (!isDayInQuestMonth(drillsDay, month) || drillsDay > today)) {
        throw new ApiError(400, 'Check the drill date.');
      }
      if (!drillsDay) drillsDone = [];
    } else if (drillsDay !== today) {
      // During anonymous-to-account migration, ignore stale-day drill ticks across midnight.
      drillsDay = '';
      drillsDone = [];
    }

    const incoming: QuestProgress = {
      version: 1,
      month,
      level: raw.level,
      checkedDays: [...uniqueDays].sort(),
      drillsDay,
      drillsDone,
    };

    const result = await db.$transaction(
      async (tx) => {
        const existing = await tx.questProgress.findUnique({
          where: { userId_month: { userId: actor.id, month } },
          select: { progress: true },
        });
        const next =
          mode === 'merge'
            ? mergeQuestProgress(
                existing ? parseQuestProgressRecord(existing.progress, month, null, today) : null,
                incoming,
                month,
                null,
                today,
              )
            : incoming;
        const saved = await tx.questProgress.upsert({
          where: { userId_month: { userId: actor.id, month } },
          create: { userId: actor.id, month, progress: next },
          update: { progress: next },
          select: { month: true, updatedAt: true },
        });
        return {
          month: saved.month,
          progress: next,
          updatedAt: saved.updatedAt.toISOString(),
          merged: mode === 'merge',
        };
      },
      { isolationLevel: 'Serializable' },
    );

    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return safeError(error);
  }
}

async function remove(request: Request) {
  try {
    const actor = await requireUser();
    checkOrigin(request);
    await rateLimit(actor.id, 'quest-progress', 60);

    const params = new URL(request.url).searchParams;
    rejectForeignUser(params, actor.id);

    const month = params.get('month') ?? '';
    if (!isValidQuestMonth(month)) {
      throw new ApiError(400, 'Choose a valid quest month.');
    }

    const deleted = await db.$transaction(async (tx) => {
      const result = await tx.questProgress.deleteMany({
        where: { userId: actor.id, month },
      });
      if (result.count > 0) {
        await tx.auditEvent.create({
          data: {
            actorId: actor.id,
            targetId: actor.id,
            action: 'questProgress.delete',
            detailsJson: { month },
          },
        });
      }
      return result.count > 0;
    });

    return NextResponse.json({ ok: true, deleted, month }, { headers: NO_STORE });
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/quest-progress', get);
export const PUT = loggedRoute('/api/quest-progress', put);
export const DELETE = loggedRoute('/api/quest-progress', remove);
