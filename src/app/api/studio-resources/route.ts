import { NextResponse } from 'next/server';
import { db, isSqliteDatabase } from '@/lib/db';
import { requireStudio } from '@/lib/studio-access';
import { loggedRoute } from '@/lib/request-log';
import { requireUser, readJson, rateLimit, safeError, ApiError } from '@/lib/security';
import { resourceCommand, resourceMonth } from '@/lib/studio-resources';
import { studioToday } from '@/lib/studio-operations';
import { writeMetrics } from '@/lib/metrics-write';

export const GET = loggedRoute('/api/studio-resources', async (request) => {
  try {
    const actor = await requireUser();
    const month = resourceMonth.parse(new URL(request.url).searchParams.get('month'));
    const result = await db.$transaction(async (tx) => {
      const { studio } = await requireStudio(actor.id, 'admin', undefined, tx);
      const owner = studio.ownerId === actor.id;
      const staff = await tx.studioStaff.findMany({
        where: { studioId: studio.id },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          status: true,
          days: { where: { date: { startsWith: month + '-' } }, orderBy: { date: 'asc' } },
          ...(owner ? { pay: { where: { month } } } : {}),
        },
      });
      const assets = await tx.studioAsset.findMany({
        where: { studioId: studio.id },
        orderBy: { due: 'asc' },
        include: {
          services: { where: { date: { startsWith: month + '-' } }, orderBy: { date: 'desc' } },
        },
      });
      return { owner, staff, assets };
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return safeError(e);
  }
});
export const POST = loggedRoute('/api/studio-resources', async (request) => {
  try {
    const actor = await requireUser();
    const command = resourceCommand.parse(await readJson(request));
    await rateLimit(actor.id, 'resources', 60);
    const today = studioToday();
    await writeMetrics(
      () =>
        db.$transaction(
          async (tx) => {
            const { studio } = await requireStudio(actor.id, 'admin', undefined, tx);
            const studioId = studio.id;
            let targetId: string;
            if ('staffId' in command) {
              const staffId = command.staffId;
              if (
                !(await tx.studioStaff.findFirst({
                  where: { id: staffId, studioId, status: 'active' },
                }))
              )
                throw new ApiError(404, 'Active staff member unavailable.');
              if (command.action === 'pay') {
                if (studio.ownerId !== actor.id)
                  throw new ApiError(403, 'Only the owner can manage pay.');
                const { month, salaryPaise, commissionPaise, paid } = command;
                const where = { staffId_month: { staffId, month } };
                const existing = await tx.staffPay.findUnique({ where });
                if (existing?.paidOn) throw new ApiError(409, 'Paid records are locked.');
                const fields = { salaryPaise, commissionPaise, paidOn: paid ? today : null };
                targetId = (
                  await tx.staffPay.upsert({
                    where,
                    create: { staffId, month, ...fields },
                    update: fields,
                  })
                ).id;
              } else {
                const { date, start, finish, status } = command;
                if (date > today && (status === 'Present' || status === 'Absent'))
                  throw new ApiError(400, 'Attendance cannot be marked in advance.');
                targetId = (
                  await tx.staffDay.upsert({
                    where: { staffId_date: { staffId, date } },
                    create: { staffId, date, start, finish, status },
                    update: { start, finish, status },
                  })
                ).id;
              }
            } else if (command.action === 'asset') {
              const { tag, label, due, status } = command;
              if (await tx.studioAsset.findUnique({ where: { studioId_tag: { studioId, tag } } }))
                throw new ApiError(409, 'That inventory tag is already in use.');
              targetId = (
                await tx.studioAsset.create({ data: { studioId, tag, label, due, status } })
              ).id;
            } else {
              const { assetId, id, date, note, costPaise, due, status } = command;
              const asset = await tx.studioAsset.findFirst({
                where: { id: assetId, studioId },
                include: { services: { orderBy: { date: 'desc' }, take: 1 } },
              });
              if (!asset) throw new ApiError(404, 'Equipment unavailable.');
              if (date > today || date < (asset.services[0]?.date ?? ''))
                throw new ApiError(400, 'Use a date from the most recent service through today.');
              if (await tx.assetService.findUnique({ where: { id } }))
                throw new ApiError(409, 'Service already recorded.');
              await tx.assetService.create({ data: { id, assetId, date, note, costPaise } });
              await tx.studioAsset.update({ where: { id: assetId }, data: { due, status } });
              targetId = id;
            }
            await tx.auditEvent.create({
              data: { targetId, actorId: actor.id, action: 'studio.' + command.action },
            });
          },
          { isolationLevel: 'Serializable' },
        ),
      isSqliteDatabase(),
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return safeError(e);
  }
});
