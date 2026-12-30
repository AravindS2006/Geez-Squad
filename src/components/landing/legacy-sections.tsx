'use client';
import { useEffect } from 'react';
// Old posts and bookmarks pointed to sections on the original single-page site.
const movedSections: Record<string, string> = {
  challenges: '/quests',
  scan: '/explore?view=lab#scan',
  lab: '/explore?view=lab#lab',
  coaches: '/coaches',
  ...Object.fromEntries(
    ['about', 'studio', 'programs', 'online', 'plans', 'visit'].map((id) => [id, '/explore#' + id]),
  ),
  ...Object.fromEntries(
    ['stories', 'stars', 'squad-life', 'community'].map((id) => [
      id,
      '/explore?view=stories#' + id,
    ]),
  ),
};

export function LegacySections() {
  useEffect(() => {
    if (window.location.pathname !== '/') return;
    const followSection = () => {
      const key = window.location.hash.slice(1);
      if (!Object.hasOwn(movedSections, key)) return;
      const target = new URL(movedSections[key], window.location.origin);
      if (new URLSearchParams(window.location.search).has('preview'))
        target.searchParams.set('preview', '1');
      window.location.replace(target.href);
    };
    followSection();
    window.addEventListener('hashchange', followSection);
    return () => window.removeEventListener('hashchange', followSection);
  }, []);
  return null;
}
