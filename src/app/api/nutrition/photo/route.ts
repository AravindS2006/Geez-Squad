import { NextResponse } from 'next/server';
import { ApiError, checkOrigin, rateLimit, requireUser, safeError } from '@/lib/security';
import { loggedRoute } from '@/lib/request-log';
import { recognizeMeal } from '@/lib/meal-photo';

export const POST = loggedRoute('/api/nutrition/photo', async (request) => {
  try {
    checkOrigin(request);
    const actor = await requireUser();
    if (request.headers.get('x-meal-consent') !== 'openai')
      throw new ApiError(400, 'Confirm photo sharing first.');
    const key = process.env.GEEZ_MEAL_PHOTO_KEY;
    if (!key) throw new ApiError(503, 'Food recognition is unavailable. Enter the meal below.');
    if (request.headers.get('content-type') !== 'image/jpeg')
      throw new ApiError(415, 'Choose a JPEG image.');
    await rateLimit(actor.id, 'meal-photo', 4);
    const reader = request.body?.getReader();
    if (!reader) throw new ApiError(400, 'Missing image.');
    const image = new Uint8Array(1024 * 1024);
    let size = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (size + part.value.length > image.length) {
        await reader.cancel();
        throw new ApiError(413, 'Choose a smaller image.');
      }
      image.set(part.value, size);
      size += part.value.length;
    }
    if (image[0] !== 255 || image[1] !== 216 || image[size - 2] !== 255 || image[size - 1] !== 217)
      throw new ApiError(400, 'Invalid image.');
    try {
      return NextResponse.json({ items: await recognizeMeal(image.subarray(0, size), key) });
    } catch {
      throw new ApiError(502, 'Recognition failed. Enter the meal below.');
    }
  } catch (error) {
    return safeError(error);
  }
});
