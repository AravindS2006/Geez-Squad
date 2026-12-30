import { z } from 'zod';
export const repository = 'https://github.com/AravindS2006/Geez-Squad';
const release = z.object({
  tag_name: z.string().regex(/^android-v[0-9][a-zA-Z0-9.-]*$/),
  draft: z.literal(false),
  prerelease: z.literal(false),
  assets: z.array(z.object({ name: z.string(), size: z.number(), state: z.string() })),
});
export function publishedAndroid(data: unknown) {
  if (!Array.isArray(data)) return null;
  for (const item of data) {
    const parsed = release.safeParse(item);
    if (!parsed.success) continue;
    const { tag_name: tag, assets } = parsed.data;
    const apk = assets.find(
      (a) => a.name === 'Geez-Squad.apk' && a.size > 0 && a.state === 'uploaded',
    );
    if (apk)
      return {
        tag,
        size: (apk.size / 1048576).toFixed(1),
        url: repository + '/releases/download/' + tag + '/Geez-Squad.apk',
        notes: repository + '/releases/tag/' + tag,
      };
  }
  return null;
}
export async function latestAndroid() {
  try {
    const response = await fetch(
      'https://api.github.com/repos/AravindS2006/Geez-Squad/releases?per_page=30',
      { next: { revalidate: 300 }, signal: AbortSignal.timeout(3500) },
    );
    return response.ok ? publishedAndroid(await response.json()) : null;
  } catch {
    return null;
  }
}
