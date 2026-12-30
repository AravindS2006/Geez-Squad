import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  return [
    '',
    '/quests',
    '/companion',
    '/explore',
    '/explore?view=stories',
    '/explore?view=lab',
    '/scan',
    '/coaches',
    '/demo',
    '/login',
    '/privacy',
    '/terms',
  ].map((path) => ({
    url: `${origin}${path}`,
    changeFrequency: 'monthly',
    priority: path ? 0.6 : 1,
  }));
}
