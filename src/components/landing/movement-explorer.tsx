'use client';
/**
 * Interactive movement explorer: pick a mobility drill or a workout and an animated figure
 * performs it beside the coaching cues. Arrow keys move between drills (tabs pattern).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { movements, type Movement } from '@/lib/landing-content';
import { figurePoses, posePath } from './figures';
import s from './landing.module.css';

/**
 * SMIL morphs run on the main thread every frame and CSS cannot pause them, so the figure
 * pauses its own animation whenever it is off screen (the page stays idle while scrolling
 * elsewhere).
 */
function usePauseOffscreen(ref: React.RefObject<SVGSVGElement | null>, key: string) {
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) svg.unpauseAnimations();
      else svg.pauseAnimations();
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [ref, key]);
}

function Figure({ movement, animate }: { movement: Movement; animate: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  usePauseOffscreen(svg, movement.id);
  const { poses, seconds } = figurePoses[movement.figure];
  const loop = [...poses, poses[0]];
  const dur = `${seconds}s`;
  const first = poses[0];
  return (
    <svg ref={svg} viewBox="0 0 200 140" className={s.figure} aria-hidden="true" key={movement.id}>
      <path d="M14 127H186" className={s.figureFloor} />
      <path d={posePath(first)} className={s.figureBody}>
        {animate && (
          <animate
            attributeName="d"
            dur={dur}
            repeatCount="indefinite"
            calcMode="spline"
            keySplines={loop
              .slice(1)
              .map(() => '0.45 0 0.55 1')
              .join(';')}
            values={loop.map(posePath).join(';')}
          />
        )}
      </path>
      <circle cx={first.head[0]} cy={first.head[1]} r="9" className={s.figureHead}>
        {animate && (
          <>
            <animate
              attributeName="cx"
              dur={dur}
              repeatCount="indefinite"
              calcMode="spline"
              keySplines={loop
                .slice(1)
                .map(() => '0.45 0 0.55 1')
                .join(';')}
              values={loop.map((p) => p.head[0]).join(';')}
            />
            <animate
              attributeName="cy"
              dur={dur}
              repeatCount="indefinite"
              calcMode="spline"
              keySplines={loop
                .slice(1)
                .map(() => '0.45 0 0.55 1')
                .join(';')}
              values={loop.map((p) => p.head[1]).join(';')}
            />
          </>
        )}
      </circle>
    </svg>
  );
}

export function MovementExplorer() {
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setAnimate(!media?.matches);
    update();
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  const current = movements[index];
  const move = (next: number) => {
    const wrapped = (next + movements.length) % movements.length;
    setIndex(wrapped);
    tabs.current[wrapped]?.focus();
  };
  return (
    <div className={s.explorer}>
      <div className={s.explorerList} role="tablist" aria-label="Mobility drills and workouts">
        {movements.map((m, i) => (
          <button
            key={m.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            role="tab"
            id={`${id}-tab-${m.id}`}
            aria-selected={i === index}
            aria-controls={`${id}-panel`}
            tabIndex={i === index ? 0 : -1}
            className={s.explorerItem}
            onClick={() => setIndex(i)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                event.preventDefault();
                move(i + 1);
              } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
                event.preventDefault();
                move(i - 1);
              }
            }}
          >
            <span className={s.explorerKind} data-kind={m.kind}>
              {m.kind}
            </span>
            <strong>{m.name}</strong>
          </button>
        ))}
      </div>
      <div
        className={s.explorerStage}
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${current.id}`}
      >
        <div className={s.explorerArt}>
          <Figure movement={current} animate={animate} />
          <span className={s.explorerBadge}>{current.kind}</span>
        </div>
        <div className={s.explorerCopy}>
          <h3>{current.name}</h3>
          <p>{current.benefit}</p>
          <ol>
            {current.cues.map((cue) => (
              <li key={cue}>{cue}</li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
