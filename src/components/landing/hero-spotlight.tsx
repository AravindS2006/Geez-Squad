'use client';
/**
 * A soft volt spotlight that follows the pointer across the hero (mouse and pen only, so
 * phones keep scrolling smoothly). Decorative; reduced motion hides it.
 */
import { useEffect, useRef } from 'react';
import s from './landing.module.css';

export function HeroSpotlight() {
  const light = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = light.current;
    const hero = node?.parentElement;
    if (!node || !hero) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = hero.getBoundingClientRect();
        node.style.setProperty('--x', `${event.clientX - box.left}px`);
        node.style.setProperty('--y', `${event.clientY - box.top}px`);
        node.dataset.on = 'true';
      });
    };
    const leave = () => {
      delete node.dataset.on;
    };
    hero.addEventListener('pointermove', move);
    hero.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      hero.removeEventListener('pointermove', move);
      hero.removeEventListener('pointerleave', leave);
    };
  }, []);
  return <span ref={light} className={s.heroSpotlight} aria-hidden="true" />;
}
