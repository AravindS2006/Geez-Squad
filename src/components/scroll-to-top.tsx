'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { scrollProgress, showScrollTop } from '@/lib/scroll-top';
import s from './scroll-to-top.module.css';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keyboard users land where a fresh page load would put them: the first focusable control. */
function focusPageStart(self: HTMLElement) {
  for (const el of document.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (el === self || el.closest('[inert]') || el.getClientRects().length === 0) continue;
    el.focus({ preventScroll: true });
    if (document.activeElement === el) return;
  }
}

/**
 * Site-wide back-to-top button, mounted once in the root layout. It appears after the first
 * screen, and its ring fills with how far down the page the reader is. Placement and the rules
 * that hide it (live rooms, open dialogs) live in scroll-to-top.module.css.
 */
export function ScrollToTop() {
  const [shown, setShown] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let frame = 0;
    let visible = false;
    // Where the browser drives the ring from a scroll timeline (the stylesheet), scrolling
    // runs no per-frame script for it; the listener only decides whether the button shows.
    const timelineRing = !!window.CSS?.supports?.('animation-timeline: scroll()');
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const viewport = window.innerHeight;
      if (!timelineRing) {
        const progress = scrollProgress(y, document.documentElement.scrollHeight, viewport);
        // Written straight to the element so scrolling never re-renders React.
        button.current?.style.setProperty('--scroll-progress', progress.toFixed(4));
      }
      const next = showScrollTop(y, viewport);
      if (next !== visible) {
        visible = next;
        setShown(next);
      }
    };
    const schedule = () => {
      // With a native progress ring, only a threshold crossing needs React.
      if (timelineRing) update();
      else if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  function toTop(event: React.MouseEvent<HTMLButtonElement>) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    // detail is 0 for Enter or Space; a pointer click has nowhere better to send focus.
    if (event.detail === 0) focusPageStart(event.currentTarget);
  }

  return (
    <button
      ref={button}
      type="button"
      className={`${s.button} ${shown ? s.shown : ''}`}
      aria-label="Back to top"
      title="Back to top"
      data-scroll-top
      inert={!shown || undefined}
      onClick={toTop}
    >
      <svg className={s.ring} viewBox="0 0 52 52" aria-hidden="true">
        <circle className={s.track} cx="26" cy="26" r="23" />
        <circle className={s.progress} cx="26" cy="26" r="23" pathLength={100} />
      </svg>
      <span className={s.arrows} aria-hidden="true">
        <ArrowUp size={20} strokeWidth={2.5} />
        <ArrowUp size={20} strokeWidth={2.5} />
      </span>
    </button>
  );
}
