'use client';
/**
 * Keeps the landing page smooth on every device, without changing what it shows.
 * - Sleep: page zones more than a screen away from view pause every loop inside them, so the
 *   browser only animates what the visitor can see.
 * - Frame budget: a few seconds after load it samples real frame times; if this device
 *   cannot hold a smooth rate it switches the page to lite motion (no live blur, no
 *   decorative loops, reels as stills) for the rest of the visit. Reduced motion never
 *   samples: the page already stands still.
 * The choice lives on the landing root as data-motion="full|lite" (styles in the modules).
 */
import { useEffect } from 'react';
import { motionVerdict, type MotionLevel } from '@/lib/motion-budget';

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

    const known = stored();
    root.dataset.motion = known ?? 'full';
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let timer = 0;
    if (!known && !reduced) {
      const deltas: number[] = [];
      let last = 0;
      let until = 0;
      const tick = (time: number) => {
        if (last && !document.hidden) deltas.push(time - last);
        last = time;
        if (time < until) frame = requestAnimationFrame(tick);
        else {
          const level = motionVerdict(deltas);
          root.dataset.motion = level;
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
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
