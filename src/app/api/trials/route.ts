import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, readJson, safeError, localRateLimit, rateLimit } from '@/lib/security';
import { clientAddressKey } from '@/lib/client-error-report';
import { landingStudioId } from '@/lib/showcase-server';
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
    const studioId = await landingStudioId();
    if (!studioId)
      throw new ApiError(
        503,
        'Trial requests are temporarily unavailable. Please contact us on WhatsApp.',
      );
    const data = {
      studioId,
      name: input.name,
      phone,
      interest: 'Free trial · ' + input.place,
      source: 'Website',
      stage: 'new',
      followUpOn: studioToday(),
      note: input.goal,
    };
    // Retrying the same request should never reset a lead that staff have already contacted.
    await db.$transaction(
      async (tx) => {
        const { stage, ...match } = data;
        if (!(await tx.studioEnquiry.findFirst({ where: match, select: { id: true } })))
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
