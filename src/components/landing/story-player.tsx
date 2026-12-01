'use client';
/**
 * Full-screen player for the landing videos, in the style of phone stories: one clip at a time
 * with a progress bar per clip, sound on (the visitor tapped to open it), and the next clip
 * when one ends. Arrow keys, swipes or the side buttons move through the playlist; Escape,
 * the close button or a downward swipe close it, and focus goes back to the tile.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatDuration,
  KIND_LABEL,
  posterSrc,
  stepIndex,
  videoSrc,
  type LandingVideo,
} from '@/lib/landing-videos';
import { trackSite } from '@/lib/site-track';
import v from './videos.module.css';

type Controls = { toggle: () => void; restart: () => void };

/**
 * Set on <html> while the player is open. The page's silent loops stay paused under it, so
 * the clip being watched is the only video the device decodes (phones have few hardware
 * decoders, and a busy page made the celebrity clips stutter).
 */
export const STORY_OPEN = 'data-story-open';

export function StoryPlayer({
  videos,
  index,
  onIndex,
  onClose,
  label,
}: {
  videos: LandingVideo[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  /** Names the playlist for screen readers, e.g. "Member stories". */
  label: string;
}) {
  const video = videos[index];
  const layer = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<Controls | null>(null);
  const titleId = useId();
  // Sound stays on once allowed; if the browser blocks sound, the clip plays muted with a
  // "Tap for sound" button.
  const [muted, setMuted] = useState(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const go = useCallback(
    (delta: number) => {
      const next = stepIndex(index, delta, videos.length);
      // At the start, "previous" replays the first clip.
      if (next === index) {
        if (delta < 0) controlsRef.current?.restart();
        return;
      }
      onIndex(next);
    },
    [index, onIndex, videos.length],
  );
  const unmute = useCallback(() => {
    setMuted(false);
    setSoundBlocked(false);
  }, []);
  const toggleMute = useCallback(() => {
    setMuted((value) => !value);
    setSoundBlocked(false);
  }, []);

  // Once per opening: lock the page behind, pause its loops, focus the close button, and on
  // close resume the loops and give focus back to the tile that opened the player.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    root.setAttribute(STORY_OPEN, '');
    const paused = Array.from(document.querySelectorAll('video')).filter(
      (media) => !layer.current?.contains(media) && !media.paused,
    );
    for (const media of paused) media.pause();
    layer.current?.querySelector<HTMLElement>('[data-close]')?.focus();
    return () => {
      root.style.overflow = overflow;
      root.removeAttribute(STORY_OPEN);
      for (const media of paused) if (media.isConnected) void media.play().catch(() => {});
      previous?.focus?.({ preventScroll: true });
    };
  }, []);

  // Keyboard controls and the focus trap.
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === 'm' || event.key === 'M') toggleMute();
      else if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        controlsRef.current?.toggle();
      } else if (event.key === 'Tab') {
        const items = Array.from(
          layer.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [],
        );
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [go, onClose, toggleMute]);

  if (!video) return null;
  return createPortal(
    <div
      ref={layer}
      className={v.player}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={`${titleId}-count`}
    >
      {/* The poster, blurred, fills the screen behind the clip. */}
      <div
        key={video.id}
        className={v.playerBackdrop}
        style={{ backgroundImage: `url(${posterSrc(video)})` }}
        aria-hidden="true"
      />
      <button
        type="button"
        className={`${v.playerNav} ${v.playerPrev}`}
        aria-label="Previous video"
        onClick={() => go(-1)}
        disabled={index === 0}
      >
        <ChevronLeft size={26} aria-hidden="true" />
      </button>
      <div
        className={v.playerFrame}
        data-landscape={video.landscape || undefined}
        onPointerDown={(event) => {
          swipe.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={(event) => {
          const start = swipe.current;
          swipe.current = null;
          if (!start) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
          else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) onClose();
        }}
      >
        <Clip
          key={video.id}
          video={video}
          videos={videos}
          index={index}
          titleId={titleId}
          muted={muted}
          controlsRef={controlsRef}
          onSoundBlocked={() => {
            setMuted(true);
            setSoundBlocked(true);
          }}
          onToggleMute={toggleMute}
          onEnded={() => {
            if (index < videos.length - 1) onIndex(index + 1);
          }}
          onClose={onClose}
        />
        {soundBlocked && muted && (
          <button type="button" className={v.playerSound} onClick={unmute}>
            <Volume2 size={18} aria-hidden="true" /> Tap for sound
          </button>
        )}
      </div>
      <button
        type="button"
        className={`${v.playerNav} ${v.playerNext}`}
        aria-label="Next video"
        onClick={() => go(1)}
        disabled={index === videos.length - 1}
      >
        <ChevronRight size={26} aria-hidden="true" />
      </button>
      {/* The next clip's header and first frames load in the background (not the whole
          file, which would compete with the clip being watched). */}
      {videos[index + 1] && (
        <video
          key={videos[index + 1].id}
          className={v.playerWarm}
          src={videoSrc(videos[index + 1])}
          preload="metadata"
          muted
          playsInline
          aria-hidden="true"
          tabIndex={-1}
        />
      )}
      <p id={`${titleId}-count`} className={v.playerCount}>
        {label} · {index + 1} of {videos.length}
      </p>
    </div>,
    document.body,
  );
}

/** One clip. Keyed by the clip, so its progress and play state start fresh every time. */
function Clip({
  video,
  videos,
  index,
  titleId,
  muted,
  controlsRef,
  onSoundBlocked,
  onToggleMute,
  onEnded,
  onClose,
}: {
  video: LandingVideo;
  videos: LandingVideo[];
  index: number;
  titleId: string;
  muted: boolean;
  controlsRef: React.RefObject<Controls | null>;
  onSoundBlocked: () => void;
  onToggleMute: () => void;
  onEnded: () => void;
  onClose: () => void;
}) {
  const player = useRef<HTMLVideoElement>(null);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const last = index === videos.length - 1;
  // The furthest point reached, reported once for site traffic (plays and completion).
  const watchedRef = useRef(0);
  useEffect(() => {
    let reported = false;
    const report = () => {
      if (reported) return;
      reported = true;
      trackSite('video', video.id, Math.round(watchedRef.current * 100));
    };
    window.addEventListener('pagehide', report);
    return () => {
      window.removeEventListener('pagehide', report);
      report();
    };
  }, [video.id]);

  const toggle = useCallback(() => {
    const node = player.current;
    if (!node) return;
    if (node.ended) node.currentTime = 0;
    if (node.paused) void node.play().catch(() => setPaused(true));
    else node.pause();
  }, []);

  // Start playing with the current sound setting; fall back to muted if sound is refused.
  useEffect(() => {
    const node = player.current;
    if (!node) return;
    // Focus was on a control of the previous clip, which is gone: keep it in the player.
    if (document.activeElement === document.body)
      node
        .closest('[role="dialog"]')
        ?.querySelector<HTMLElement>('[data-close]')
        ?.focus({ preventScroll: true });
    node.muted = muted;
    node.play().catch((error: unknown) => {
      // Only a refusal of sound falls back to muted; an interrupted play (a newer clip or a
      // pause) is not a refusal.
      if ((error as { name?: string } | null)?.name !== 'NotAllowedError') return;
      node.muted = true;
      onSoundBlocked();
      void node.play().catch(() => setPaused(true));
    });
    // Only when the clip mounts; later sound changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (player.current) player.current.muted = muted;
  }, [muted]);
  useEffect(() => {
    controlsRef.current = {
      toggle,
      restart: () => {
        const node = player.current;
        if (!node) return;
        node.currentTime = 0;
        void node.play().catch(() => setPaused(true));
      },
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef, toggle]);

  return (
    <>
      <video
        ref={player}
        className={v.playerVideo}
        src={videoSrc(video)}
        poster={posterSrc(video)}
        playsInline
        preload="auto"
        aria-label={`${video.title}: ${video.caption}`}
        onClick={toggle}
        onPlay={() => {
          setPaused(false);
          setEnded(false);
        }}
        onPause={() => setPaused(true)}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onTimeUpdate={(event) => {
          const node = event.currentTarget;
          if (!node.duration) return;
          const at = node.currentTime / node.duration;
          setProgress(at);
          watchedRef.current = Math.max(watchedRef.current, node.ended ? 1 : at);
        }}
        onEnded={() => {
          watchedRef.current = 1;
          setProgress(1);
          setEnded(true);
          onEnded();
        }}
      />
      <div className={v.playerTop}>
        <ol className={v.playerBars} aria-hidden="true">
          {videos.map((item, i) => (
            <li key={item.id}>
              <i
                style={{ '--p': i < index ? 1 : i === index ? progress : 0 } as React.CSSProperties}
              />
            </li>
          ))}
        </ol>
        <div className={v.playerHead}>
          <div className={v.playerMeta}>
            <strong id={titleId}>{video.title}</strong>
            <small>
              {KIND_LABEL[video.kind]} · {video.caption} · {formatDuration(video.seconds)}
            </small>
          </div>
          <button
            type="button"
            className={v.playerIcon}
            aria-label={muted ? 'Turn sound on' : 'Mute'}
            onClick={onToggleMute}
          >
            {muted ? (
              <VolumeX size={20} aria-hidden="true" />
            ) : (
              <Volume2 size={20} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className={v.playerIcon}
            aria-label={ended ? 'Replay' : paused ? 'Play' : 'Pause'}
            onClick={toggle}
          >
            {ended ? (
              <RotateCcw size={20} aria-hidden="true" />
            ) : paused ? (
              <Play size={20} aria-hidden="true" />
            ) : (
              <Pause size={20} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className={v.playerIcon}
            aria-label="Close video"
            data-close
            onClick={onClose}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      </div>
      {waiting && !paused && <span className={v.playerSpinner} aria-hidden="true" />}
      {ended && last && (
        <button type="button" className={v.playerReplay} onClick={toggle}>
          <RotateCcw size={18} aria-hidden="true" /> Watch again
        </button>
      )}
    </>
  );
}
