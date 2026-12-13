import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { requireStudio } from '@/lib/studio-access';
import { loadShowcaseEntries } from '@/lib/showcase-server';
import {
  coachKey,
  missingBuiltInCoaches,
  builtInGalleryEntries,
  builtInVideoEntries,
  joinTags,
  SHOWCASE_MAX_ENTRIES,
  showcaseCommandSchema,
} from '@/lib/showcase';

/** Every showcase entry of the admin's studio, drafts included, for the Showcase screen. */
async function get() {
  try {
    const actor = await requireUser();
    const { studio } = await requireStudio(actor.id, 'admin');
    const entries = await loadShowcaseEntries(studio.id, false);
    return NextResponse.json(
      { entries, studioId: studio.id },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    return safeError(e);
  }
}

async function post(request: Request) {
  try {
    const actor = await requireUser();
    const command = showcaseCommandSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'showcase', 60);
    const result = await db.$transaction(
      async (tx) => {
        const { studio } = await requireStudio(actor.id, 'admin', undefined, tx);
        const owned = async (id: string) => {
          const row = await tx.showcaseEntry.findFirst({ where: { id, studioId: studio.id } });
          if (!row) throw new ApiError(404, 'This showcase entry is not available.');
          return row;
        };
        if (command.action === 'save') {
          const { id, tags, imageId, ...fields } = command.entry;
          if (imageId) {
            const image = await tx.showcaseImage.findFirst({
              where: { id: imageId, studioId: studio.id },
              select: { id: true },
            });
            if (!image) throw new ApiError(404, 'Upload the photo again.');
          }
          const data = { ...fields, tags: joinTags(tags), imageId };
          if (id) {
            const existing = await owned(id);
            if (existing.kind !== fields.kind)
              throw new ApiError(400, 'An entry cannot change its section.');
            await tx.showcaseEntry.update({ where: { id }, data });
            await tx.auditEvent.create({
              data: { actorId: actor.id, targetId: id, action: 'showcase.update' },
            });
            return { id };
          }
          const count = await tx.showcaseEntry.count({
            where: { studioId: studio.id, kind: fields.kind },
          });
          if (count >= SHOWCASE_MAX_ENTRIES)
            throw new ApiError(409, 'This section is full. Remove an entry first.');
          const last = await tx.showcaseEntry.findFirst({
            where: { studioId: studio.id, kind: fields.kind },
            orderBy: { position: 'desc' },
            select: { position: true },
          });
          const created = await tx.showcaseEntry.create({
            data: {
              ...data,
              studioId: studio.id,
              createdById: actor.id,
              position: (last?.position ?? -1) + 1,
            },
            select: { id: true },
          });
          if (fields.kind === 'coach') {
            const original = missingBuiltInCoaches([]).find(
              (c) => coachKey(c.name) === coachKey(fields.name),
            );
            if (original)
              await tx.studioStaff.updateMany({
                where: { studioId: studio.id, showcaseKey: 'builtin:' + original.id },
                data: { showcaseKey: 'entry:' + created.id },
              });
          }
          await tx.auditEvent.create({
            data: { actorId: actor.id, targetId: created.id, action: 'showcase.create' },
          });
          return { id: created.id };
        }
        if (command.action === 'import') {
          // Only into an empty section, so a repeated click (or a retry) never duplicates.
          const existing = await tx.showcaseEntry.count({
            where: { studioId: studio.id, kind: command.kind },
          });
          if (existing) throw new ApiError(409, 'This section already has entries.');
          const rows = command.kind === 'video' ? builtInVideoEntries() : builtInGalleryEntries();
          for (const [position, entry] of rows.slice(0, SHOWCASE_MAX_ENTRIES).entries())
            await tx.showcaseEntry.create({
              data: {
                ...entry,
                tags: joinTags(entry.tags),
                studioId: studio.id,
                createdById: actor.id,
                position,
              },
            });
          await tx.auditEvent.create({
            data: {
              actorId: actor.id,
              targetId: studio.id,
              action: `showcase.import.${command.kind}`,
            },
          });
          return { id: studio.id };
        }
        const row = await owned(command.id);
        if (command.action === 'remove') {
          if (row.kind === 'coach')
            await tx.studioStaff.updateMany({
              where: { studioId: studio.id, showcaseKey: 'entry:' + row.id },
              data: { showcaseKey: null },
            });
          await tx.showcaseEntry.delete({ where: { id: row.id } });
          // An image that no entry uses any more is deleted with its last entry.
          if (row.imageId && !(await tx.showcaseEntry.count({ where: { imageId: row.imageId } })))
            await tx.showcaseImage.deleteMany({ where: { id: row.imageId, studioId: studio.id } });
        } else if (command.action === 'publish') {
          await tx.showcaseEntry.update({
            where: { id: row.id },
            data: { published: command.published },
          });
        } else {
          const siblings = await tx.showcaseEntry.findMany({
            where: { studioId: studio.id, kind: row.kind },
            orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
            select: { id: true },
          });
          const index = siblings.findIndex((entry) => entry.id === row.id);
          const target = command.direction === 'up' ? index - 1 : index + 1;
          if (target >= 0 && target < siblings.length) {
            [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
            // Renumber the whole section so positions stay unique and gap-free.
            for (const [position, entry] of siblings.entries())
              await tx.showcaseEntry.update({ where: { id: entry.id }, data: { position } });
          }
        }
        await tx.auditEvent.create({
          data: { actorId: actor.id, targetId: row.id, action: `showcase.${command.action}` },
        });
        return { id: row.id };
      },
      { isolationLevel: 'Serializable' },
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/showcase', get);
export const POST = loggedRoute('/api/showcase', post);
