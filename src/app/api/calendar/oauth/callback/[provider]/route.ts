import { NextResponse } from 'next/server';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, requireUser, safeError } from '@/lib/security';
import { oauthProviderSchema } from '@/lib/calendar-sync';
import { appBaseOrigin, completeOAuthCallback } from '@/lib/calendar-sync-server';

async function handleGET(request: Request, context: { params: Promise<{ provider: string }> }) {
  try {
    const { provider: rawProvider } = await context.params;
    const providerResult = oauthProviderSchema.safeParse(rawProvider);
    if (!providerResult.success) {
      return NextResponse.json(
        { error: 'Unknown calendar provider.' },
        { status: 404, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
    const provider = providerResult.data;
    const user = await requireUser();
    await rateLimit(user.id, 'calendar-oauth-callback', 15);
    const url = new URL(request.url);
    const result = await completeOAuthCallback({
      userId: user.id,
      request,
      provider,
      code: url.searchParams.get('code'),
      state: url.searchParams.get('state'),
      providerError: url.searchParams.get('error'),
    });
    const destination = new URL('/app', appBaseOrigin(request.url));
    destination.searchParams.set('view', 'sessions');
    destination.searchParams.set('calendar', provider);
    destination.searchParams.set('status', result.status);
    return NextResponse.redirect(destination, {
      status: 302,
      headers: {
        'Cache-Control': 'private, no-store',
        'Set-Cookie': result.clearCookie,
        'Referrer-Policy': 'no-referrer',
      },
    });
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/calendar/oauth/callback/[provider]', handleGET);
