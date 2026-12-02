import { describe, expect, it } from 'vitest';
import { scrollProgress, showScrollTop } from '@/lib/scroll-top';

describe('scrollProgress', () => {
  it('runs from 0 at the top to 1 at the bottom', () => {
    expect(scrollProgress(0, 3000, 1000)).toBe(0);
    expect(scrollProgress(1000, 3000, 1000)).toBe(0.5);
    expect(scrollProgress(2000, 3000, 1000)).toBe(1);
  });

  it('clamps overscroll (iOS rubber band) to the 0..1 range', () => {
    expect(scrollProgress(-40, 3000, 1000)).toBe(0);
    expect(scrollProgress(2100, 3000, 1000)).toBe(1);
  });

  it('is 0 when the page fits the viewport', () => {
    expect(scrollProgress(0, 800, 1000)).toBe(0);
    expect(scrollProgress(0, 1000, 1000)).toBe(0);
  });
});

describe('showScrollTop', () => {
  it('waits until the first screen has scrolled out of view', () => {
    expect(showScrollTop(0, 844)).toBe(false);
    expect(showScrollTop(843, 844)).toBe(false);
    expect(showScrollTop(844, 844)).toBe(true);
  });

  it('stays hidden before the viewport is measured', () => {
    expect(showScrollTop(500, 0)).toBe(false);
  });
});
