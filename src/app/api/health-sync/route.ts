import { clientAddressKey } from '@/lib/client-error-report';
import { emailPolicy } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, localRateLimit, readBoundedJson, safeError, rateLimit } from '@/lib/security';
import { healthFile } from '@/lib/health-import';
import { digestSecret, issueSecret, importDays } from '@/lib/health-sync';

const input = z.union([z.strictObject({ action: z.literal('pair') }), healthFile]);
async function post(request: Request) {
  try {
    const denied = new ApiError(401, 'Pair your phone again.');
    localRateLimit(clientAddressKey(request.headers), 'health-sync-auth', 60);
    const bearer = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '');
    if (!bearer || request.headers.has('origin') || request.headers.has('cookie')) throw denied;
    const digest = digestSecret(bearer[1]);
    const link = await db.healthSync.findUnique({
      where: { digest },
      select: { userId: true, user: { select: { emailVerified: true } } },
    });
    if (!link || (emailPolicy.requireVerification && !link.user.emailVerified)) throw denied;
    const { userId } = link;
    await rateLimit(userId, 'health-sync', 12);
    const data = input.parse(await readBoundedJson(request));
    const token = 'action' in data ? issueSecret() : undefined;
    await db.$transaction(
      async (tx) => {
        const now = new Date();
        // Claim the credential inside the write transaction. Pairing consumes the code once.
        const claimed = await tx.healthSync.updateMany({
          where: { userId, digest, expiresAt: { gt: now }, pairedAt: token ? null : { not: null } },
          data: token
            ? {
                digest: digestSecret(token),
                pairedAt: now,
                expiresAt: new Date(now.getTime() + 90 * 86400000),
              }
            : { syncedAt: now },
        });
        if (!claimed.count) throw denied;
        if (!('action' in data)) await importDays(tx, userId, data, true);
        await tx.auditEvent.create({
          data: {
            actorId: userId,
            targetId: userId,
            action: token ? 'health.paired' : 'health.synced',
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    return NextResponse.json(
      { ok: true, token },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return safeError(error);
  }
}
export const POST = loggedRoute('/api/health-sync', post);
