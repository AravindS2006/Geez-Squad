import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, readJson, safeError, localRateLimit, rateLimit } from '@/lib/security';
import { clientAddressKey } from '@/lib/client-error-report';
import { landingStudioId, loadShowcaseEntries } from '@/lib/showcase-server';
import { publicShowcase, studioMonth } from '@/lib/showcase';
import { studioToday } from '@/lib/studio-operations';
import { trialSchema, trialPhone } from '@/lib/trial';

async function submit(request: Request) {
  try {
    const body = await readJson(request);
    localRateLimit(clientAddressKey(request.headers), 'trial', 5);
    const input = trialSchema.parse(body);
    const phone = trialPhone(input.code, input.phone);
    if (!phone) throw new ApiError(400, 'Check your phone number and country code.');
    await rateLimit('anonymous-all', 'trial', 60);
    await db.$transaction(
      async (tx) => {
        const studioId = await landingStudioId(tx);
        if (!studioId)
          throw new ApiError(
            503,
            'Requests are temporarily unavailable. Please contact us on WhatsApp.',
          );
        const quest = 'quest' in input ? input.quest : undefined;
        let interest = 'Free trial · ' + input.place;
        if (quest) {
          const entries = await loadShowcaseEntries(studioId, false, tx);
          const now = new Date();
          const { challenge } = publicShowcase(entries, now);
          const month = studioMonth(now);
          if (quest.month !== month || quest.title !== challenge.title || quest.id !== challenge.id)
            throw new ApiError(409, 'This quest has changed. Refresh to see the latest quest.');
          const reference = challenge.id ? ' · ' + challenge.id.slice(-8) : '';
          interest = `Free quest · ${month} · ${challenge.title} · ${input.place}${reference}`;
        }
        const data = {
          studioId,
          name: input.name,
          phone,
          interest,
          source: quest?.source ?? 'Website',
          stage: 'new',
          followUpOn: studioToday(),
          note: input.goal,
        };
        // Retrying the same request should never reset a lead that staff have already contacted.
        const { stage, ...match } = data;
        // A staff edit or a second link to the same quest must not reopen a request.
        const where = quest ? { studioId, name: input.name, phone, interest } : match;
        if (!(await tx.studioEnquiry.findFirst({ where, select: { id: true } })))
          await tx.studioEnquiry.create({ data: { ...match, stage } });
      },
      { isolationLevel: 'Serializable' },
    );
    return Response.json({ received: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return safeError(error);
  }
}
export const POST = loggedRoute('/api/trials', submit);
