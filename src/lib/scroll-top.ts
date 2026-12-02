/**
 * Scroll maths for the back-to-top button (src/components/scroll-to-top.tsx). Pure so it can be
 * unit tested without a browser.
 */

/** Share of the page scrolled, from 0 at the top to 1 at the bottom. 0 when the page fits. */
export function scrollProgress(scrollY: number, scrollHeight: number, viewportHeight: number) {
  const range = scrollHeight - viewportHeight;
  if (!(range > 0)) return 0;
  return Math.min(1, Math.max(0, scrollY / range));
}

/** The button appears once the first screen has scrolled out of view. */
export function showScrollTop(scrollY: number, viewportHeight: number) {
  return viewportHeight > 0 && scrollY >= viewportHeight;
}
