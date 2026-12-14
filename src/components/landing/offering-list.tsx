'use client';

import { useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import s from './landing.module.css';

export function OfferingList({
  kind,
  count,
  children,
}: {
  kind: 'programs' | 'plans';
  count: number;
  children: ReactNode;
}) {
  const list = useRef<HTMLOListElement>(null);
  const label = kind === 'plans' ? 'coaching plans' : 'programs';
  function step(direction: number) {
    const node = list.current;
    if (!node || !node.firstElementChild) return;
    const end = node.scrollWidth - node.clientWidth;
    const left =
      direction > 0 && node.scrollLeft >= end - 1
        ? 0
        : direction < 0 && node.scrollLeft <= 1
          ? end
          : node.scrollLeft + direction * node.firstElementChild.getBoundingClientRect().width;
    node.scrollTo({
      left,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  }
  return (
    <>
      <div className={s.carouselNav + ' ' + s.offeringNav}>
        <span>
          {count} {label}
        </span>
        <button type="button" aria-label={'Previous ' + kind} onClick={() => step(-1)}>
          <ChevronLeft size={20} aria-hidden />
        </button>
        <button type="button" aria-label={'Next ' + kind} onClick={() => step(1)}>
          <ChevronRight size={20} aria-hidden />
        </button>
      </div>
      <ol ref={list} className={s[kind]} aria-label={label}>
        {children}
      </ol>
    </>
  );
}
