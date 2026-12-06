'use client';
/**
 * Keeps the landing page smooth on every device, without changing what it shows.
 * - Sleep: page zones more than a screen away from view get data-asleep, which pauses the
 *   endless loops inside them, so the browser only animates what the visitor can see. The
 *   stylesheets name each looping element: a rule over every descendant restyled thousands
 *   of elements whenever a zone crossed the margin and hitched the scroll there. (CSS play
 *   state, not the animation API, so the reels' own pause rules keep working.)
 * - Touch screens start in lite motion (no live blur, decorative loops off; the reel wall,
 *   marquees and scroll reveals still move), so scrolling stays smooth under a thumb.
 * - Frame budget: elsewhere, a few seconds after load it samples real frame times; if this
 *   device cannot hold a smooth rate it switches to lite motion for the rest of the visit.
 *   Reduced motion never samples: the page already stands still.
 * The choice lives on the landing root and on <html> as data-motion="full|lite" (<html> so
 * fixed controls outside the landing, like the assistant launcher, follow it too).
 */
import { useEffect } from 'react';
import { motionVerdict, startingMotion, type MotionLevel } from '@/lib/motion-budget';

const STORE = 'geez-motion';
const SAMPLE_AFTER_MS = 1500;
const SAMPLE_FOR_MS = 2500;

function stored(): MotionLevel | null {
  try {
    const value = sessionStorage.getItem(STORE);
    return value === 'lite' || value === 'full' ? value : null;
  } catch {
    return null;
  }
}

export function MotionGovernor() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-landing-theme]');
    if (!root) return;

    // Sleep zones well before and after the viewport (a full screen of margin), so a zone
    // is awake again long before it scrolls in.
    const zones = [...root.querySelectorAll<HTMLElement>('main > *, footer')];
    const sleeper = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) entry.target.removeAttribute('data-asleep');
          else entry.target.setAttribute('data-asleep', '');
        }
      },
      { rootMargin: '100% 0px' },
    );
    zones.forEach((zone) => sleeper.observe(zone));

    const html = document.documentElement;
    const media = (query: string) => !!window.matchMedia?.(query).matches;
    const start = startingMotion({
      stored: stored(),
      touch: media('(hover: none) and (pointer: coarse)'),
      reduced: media('(prefers-reduced-motion: reduce)'),
    });
    root.dataset.motion = html.dataset.motion = start.level;
    let frame = 0;
    let timer = 0;
    if (start.sample) {
      const deltas: number[] = [];
      let last = 0;
      let until = 0;
      const tick = (time: number) => {
        if (last && !document.hidden) deltas.push(time - last);
        last = time;
        if (time < until) frame = requestAnimationFrame(tick);
        else {
          const level = motionVerdict(deltas);
          root.dataset.motion = html.dataset.motion = level;
          // Decorative loops already playing stop now; they stay off in lite motion.
          if (level === 'lite')
            root.querySelectorAll<HTMLVideoElement>('video[data-decor]').forEach((clip) => {
              clip.pause();
            });
          try {
            sessionStorage.setItem(STORE, level);
          } catch {
            // Private modes may refuse storage; the page samples again next visit.
          }
        }
      };
      timer = window.setTimeout(() => {
        frame = requestAnimationFrame((time) => {
          until = time + SAMPLE_FOR_MS;
          tick(time);
        });
      }, SAMPLE_AFTER_MS);
    }

    return () => {
      sleeper.disconnect();
      delete html.dataset.motion;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
