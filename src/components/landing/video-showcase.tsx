'use client';
/**
 * The landing page's video sections, all opening the same story player:
 * - StarSessions: a cinematic band (a muted loop behind the heading) with the celebrity reels.
 * - MemberStories: a snap rail of member testimonials.
 * - SquadLife: challenges, coach awards and the studio floor, with filter chips.
 * Tiles show a poster, then a silent five-second loop while on screen. Loops never play when
 * the visitor asks for reduced motion or data saving, and their files load only near the
 * viewport, so the page stays light.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import {
  formatDuration,
  KIND_LABEL,
  posterSrc,
  previewSrc,
  previewsAllowed,
  totalMinutes,
  type LandingVideo,
  type VideoKind,
} from '@/lib/landing-videos';
import type { Celebrity } from '@/lib/showcase';
import { STORY_OPEN, StoryPlayer } from './story-player';
import s from './landing.module.css';
import v from './videos.module.css';

type Connection = {
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};
const connection = () =>
  typeof navigator === 'undefined'
    ? undefined
    : (navigator as Navigator & { connection?: Connection }).connection;

function subscribeMotion(update: () => void) {
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  media?.addEventListener('change', update);
  connection()?.addEventListener?.('change', update);
  return () => {
    media?.removeEventListener('change', update);
    connection()?.removeEventListener?.('change', update);
  };
}
function motionSnapshot() {
  return previewsAllowed({
    reducedMotion: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    saveData: !!connection()?.saveData,
  });
}
/** Whether silent loops may play (never during server rendering). */
function usePreviewsAllowed() {
  return useSyncExternalStore(subscribeMotion, motionSnapshot, () => false);
}

/** Admin uploads are already resized and served by the showcase API. */
const isUploaded = (src: string) => src.startsWith('/api/');

const HOVER_QUERY = '(hover: hover) and (pointer: fine)';
function subscribeHover(update: () => void) {
  const media = window.matchMedia?.(HOVER_QUERY);
  media?.addEventListener('change', update);
  return () => media?.removeEventListener('change', update);
}
/**
 * Mouse-driven screens (laptops, desktops). Phones decode only a few videos at once in
 * hardware, so places that already play a large loop keep their tiles still on touch screens.
 */
function useCanHover() {
  return useSyncExternalStore(
    subscribeHover,
    () => !!window.matchMedia?.(HOVER_QUERY).matches,
    () => false,
  );
}

/**
 * Plays a muted loop while enough of it is on screen (`share`, 60% by default; less for a
 * band taller than a phone screen); loads it only within `margin` of the viewport.
 */
function useInViewLoop<T extends HTMLElement>(enabled: boolean, share = 0.6, margin = '300px') {
  const boxRef = useRef<T>(null);
  const loopRef = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = boxRef.current;
    if (!enabled || !node) return;
    const nearby = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setNear(true);
          nearby.disconnect();
        }
      },
      { rootMargin: margin },
    );
    const visible = new IntersectionObserver(
      ([entry]) => {
        const media = loopRef.current;
        if (!media) return;
        // The story player pauses the page's loops while it is open; layout changes behind it
        // (the page lock) must not start them again.
        const playerOpen = document.documentElement.hasAttribute(STORY_OPEN);
        if (entry && entry.intersectionRatio >= share && !playerOpen)
          void media.play().catch(() => {});
        else media.pause();
      },
      { threshold: [0, share] },
    );
    nearby.observe(node);
    visible.observe(node);
    return () => {
      nearby.disconnect();
      visible.disconnect();
    };
  }, [enabled, near, share, margin]);
  return { boxRef, loopRef, load: enabled && near };
}

function VideoTile({
  video,
  onOpen,
  showKind = false,
  sizes,
  loops = true,
}: {
  video: LandingVideo;
  onOpen: () => void;
  showKind?: boolean;
  sizes: string;
  /** False keeps the tile a still poster (with a slow zoom) instead of a silent loop. */
  loops?: boolean;
}) {
  const allowed = usePreviewsAllowed();
  const preview = previewSrc(video);
  const { boxRef, loopRef, load } = useInViewLoop<HTMLButtonElement>(allowed && loops && !!preview);
  const [live, setLive] = useState(false);
  return (
    <button
      ref={boxRef}
      type="button"
      className={v.tile}
      data-kind={video.kind}
      data-still={(allowed && !loops) || undefined}
      onClick={onOpen}
      aria-label={[
        `Play ${video.title}`,
        video.caption,
        video.seconds > 0 && formatDuration(video.seconds),
      ]
        .filter(Boolean)
        .join(', ')}
    >
      <Image
        src={posterSrc(video)}
        alt=""
        fill
        sizes={sizes}
        className={v.tilePoster}
        unoptimized={isUploaded(posterSrc(video))}
      />
      {load && preview && (
        <video
          ref={loopRef}
          className={v.tileLoop}
          data-live={live || undefined}
          src={preview}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          tabIndex={-1}
          onPlaying={() => setLive(true)}
          onPause={() => setLive(false)}
        />
      )}
      <span className={v.tileShade} aria-hidden="true" />
      {showKind && <span className={v.tileKind}>{KIND_LABEL[video.kind]}</span>}
      {video.seconds > 0 && <span className={v.tileTime}>{formatDuration(video.seconds)}</span>}
      <span className={v.tilePlay} aria-hidden="true">
        <Play size={20} fill="currentColor" />
      </span>
      <span className={v.tileText}>
        <strong>{video.title}</strong>
        <small>{video.caption}</small>
      </span>
    </button>
  );
}

/** Opening state for the shared player, with focus going back to the tile on close. */
function usePlayer() {
  const [open, setOpen] = useState<{ list: LandingVideo[]; index: number } | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const setIndex = useCallback(
    (index: number) => setOpen((current) => (current ? { ...current, index } : current)),
    [],
  );
  return { open, setOpen, close, setIndex };
}

function Rail({
  videos,
  label,
  showKind,
  onOpen,
  listKey,
  children,
}: {
  videos: LandingVideo[];
  label: string;
  showKind?: boolean;
  onOpen: (index: number) => void;
  /** Changing it starts the list afresh (scrolled to the start), e.g. on a new filter. */
  listKey?: string;
  /** The row above the rail (a count or filters); the scroll buttons sit at its end. */
  children: React.ReactNode;
}) {
  const track = useRef<HTMLUListElement>(null);
  const scroll = (direction: number) => {
    const node = track.current;
    const card = node?.querySelector('li');
    if (!node || !card) return;
    node.scrollBy({
      left: direction * (card.getBoundingClientRect().width + 14) * 2,
      behavior: 'smooth',
    });
  };
  return (
    <div className={v.railWrap}>
      <div className={v.railHead}>
        {children}
        <div className={v.railNav}>
          <button type="button" aria-label={`Scroll ${label} back`} onClick={() => scroll(-1)}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" aria-label={`Scroll ${label} forward`} onClick={() => scroll(1)}>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      <ul key={listKey} className={v.rail} ref={track} aria-label={label}>
        {videos.map((video, index) => (
          <li key={video.key ?? video.id} style={{ '--i': index } as React.CSSProperties}>
            <VideoTile
              video={video}
              showKind={showKind}
              onOpen={() => onOpen(index)}
              sizes="(max-width: 760px) 62vw, 260px"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Celebrity sessions: a cinematic loop behind the heading, with the celebrity reels. */
export function StarSessions({
  videos: stars,
  celebrities = [],
}: {
  videos: LandingVideo[];
  celebrities?: Celebrity[];
}) {
  const cinematic = stars.find((video) => video.landscape) ?? stars[0];
  const reels = stars.filter((video) => video !== cinematic);
  const cinematicPreview = cinematic ? previewSrc(cinematic) : null;
  const allowed = usePreviewsAllowed();
  const canHover = useCanHover();
  // The band sits just below the hero: its loop (a light, silent 960 px copy of the clip)
  // loads only once it scrolls into view.
  const {
    boxRef: bandRef,
    loopRef: bandLoopRef,
    load: bandLoad,
  } = useInViewLoop<HTMLDivElement>(allowed && !!cinematicPreview, 0.25, '0px');
  const { open, setOpen, close, setIndex } = usePlayer();
  return (
    <div className={v.stars} ref={bandRef}>
      <div className={v.starsBackdrop} aria-hidden="true">
        {/* The poster shows until the loop runs (and instead of it for reduced motion). */}
        {cinematic && (
          <Image
            src={posterSrc(cinematic)}
            alt=""
            fill
            sizes="100vw"
            className={v.starsPoster}
            priority={false}
            unoptimized={isUploaded(posterSrc(cinematic))}
          />
        )}
        {bandLoad && cinematicPreview && (
          <video
            ref={bandLoopRef}
            className={v.starsLoop}
            src={cinematicPreview}
            muted
            loop
            playsInline
            preload="auto"
            tabIndex={-1}
          />
        )}
      </div>
      <div className={v.starsInner}>
        <div className={v.starsCopy}>
          <span className={s.kicker}>Celebrity sessions</span>
          <h2 id="stars-title" className={s.display}>
            Where stars train
          </h2>
          <p>
            Actors and creators trust Geez Squad with their training. Watch their sessions, filmed
            on our studio floor.
          </p>
          <div className={v.starsActions}>
            <button
              type="button"
              className={s.ctaLime}
              onClick={() => setOpen({ list: stars, index: 0 })}
            >
              <Play size={18} fill="currentColor" aria-hidden="true" /> Watch the sessions
            </button>
            <span className={v.starsMeta}>
              {stars.length} sessions · {totalMinutes(stars)} min
            </span>
          </div>
          {celebrities.length > 0 && (
            <ul className={v.celebs} aria-label="Celebrities who train with us">
              {celebrities.map((celebrity, index) => (
                <li key={celebrity.id} style={{ '--i': index } as React.CSSProperties}>
                  <span className={v.celebPhoto}>
                    <Image src={celebrity.photo} alt="" fill sizes="72px" unoptimized />
                  </span>
                  <span className={v.celebText}>
                    <strong>{celebrity.name}</strong>
                    {celebrity.role && <small>{celebrity.role}</small>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <ul className={v.starsReels} aria-label="Celebrity sessions">
          {reels.map((video, index) => (
            <li key={video.key ?? video.id} style={{ '--i': index } as React.CSSProperties}>
              <VideoTile
                video={video}
                onOpen={() => setOpen({ list: stars, index: stars.indexOf(video) })}
                sizes="(max-width: 760px) 44vw, 240px"
                loops={canHover}
              />
            </li>
          ))}
        </ul>
      </div>
      {open && (
        <StoryPlayer
          videos={open.list}
          index={open.index}
          onIndex={setIndex}
          onClose={close}
          label="Celebrity sessions"
        />
      )}
    </div>
  );
}

/** Member testimonials in a snap rail. */
export function MemberStories({ videos: stories }: { videos: LandingVideo[] }) {
  const { open, setOpen, close, setIndex } = usePlayer();
  return (
    <>
      <Rail
        videos={stories}
        label="Member stories"
        onOpen={(index) => setOpen({ list: stories, index })}
      >
        <p className={v.railMeta}>
          <b>{stories.length}</b> stories · <b>{totalMinutes(stories)}</b> min · tap one to watch
          with sound
        </p>
      </Rail>
      {open && (
        <StoryPlayer
          videos={open.list}
          index={open.index}
          onIndex={setIndex}
          onClose={close}
          label="Member stories"
        />
      )}
    </>
  );
}

const SQUAD_FILTERS: { id: 'all' | VideoKind; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'challenge', label: 'Challenges' },
  { id: 'award', label: 'Awards' },
  { id: 'squad', label: 'Squad' },
];

/** Challenges, coach awards and the studio floor. */
export function SquadLife({ videos: all }: { videos: LandingVideo[] }) {
  const [filter, setFilter] = useState<'all' | VideoKind>('all');
  const shown = filter === 'all' ? all : all.filter((video) => video.kind === filter);
  const { open, setOpen, close, setIndex } = usePlayer();
  return (
    <>
      <Rail
        listKey={filter}
        videos={shown}
        label="Squad videos"
        showKind
        onOpen={(index) => setOpen({ list: shown, index })}
      >
        <div className={s.filterRow} role="group" aria-label="Filter squad videos">
          {SQUAD_FILTERS.map((item) => {
            const count =
              item.id === 'all' ? all.length : all.filter((video) => video.kind === item.id).length;
            return (
              <button
                key={item.id}
                type="button"
                className={s.filterChip}
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                {item.label} <span className={v.chipCount}>{count}</span>
              </button>
            );
          })}
        </div>
      </Rail>
      {open && (
        <StoryPlayer
          videos={open.list}
          index={open.index}
          onIndex={setIndex}
          onClose={close}
          label="Inside the squad"
        />
      )}
    </>
  );
}
