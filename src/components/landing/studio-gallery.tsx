'use client';
/**
 * "Who we are" gallery: a large photo that cross-fades through the studio's photos with a slow
 * Ken Burns drift, a strip of thumbnails to jump between them, a source badge (studio,
 * Instagram, Facebook, Google, Maps) on each, and live tiles that open the studio's Instagram,
 * Google Maps listing and reviews. Hovering or focusing holds the current photo; reduced motion
 * stops the rotation and the drift.
 */
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowUpRight, Heart, MapPin, Pause, Play } from 'lucide-react';
import { GeezMark } from '@/components/geez-mark';
import type { GallerySource, GalleryShot } from '@/lib/landing-content';
import { FacebookGlyph, GoogleGlyph, InstagramGlyph } from './social-icons';
import s from './landing.module.css';

const ROTATE_MS = 4200;

/**
 * Keeps a photo's subject in frame when it is cropped: the same point anchors the crop and
 * the slow zoom, so the drift never pushes faces out of the frame.
 */
const focusStyle = (shot: GalleryShot) =>
  shot.focus ? { objectPosition: shot.focus, transformOrigin: shot.focus } : undefined;

const SOURCE: Record<
  GallerySource,
  { label: string; Icon: (p: { size?: number }) => React.JSX.Element }
> = {
  studio: { label: 'At the studio', Icon: ({ size }) => <MapPin size={size} aria-hidden="true" /> },
  instagram: { label: 'Instagram', Icon: InstagramGlyph },
  facebook: { label: 'Facebook', Icon: FacebookGlyph },
  google: { label: 'Google', Icon: GoogleGlyph },
  maps: { label: 'Google Maps', Icon: ({ size }) => <MapPin size={size} aria-hidden="true" /> },
};

export function StudioGallery({
  shots,
  years,
  instagram,
  facebook,
  maps,
  reviews,
  area,
}: {
  shots: GalleryShot[];
  years: string;
  instagram: string;
  facebook: string;
  maps: string;
  reviews: string;
  area: string;
}) {
  const [index, setIndex] = useState(0);
  const gallery = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [previous, setPrevious] = useState<number | null>(null);
  function selectPhoto(next: number) {
    setPrevious(index);
    setIndex(next);
  }
  useEffect(() => {
    const node = gallery.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, [shots.length]);
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  // Once the visitor uses Pause/Play, that choice wins over the hover/focus hold: otherwise
  // the pointer resting on (or focus staying in) the button kept the photos held after Play.
  const [chosen, setChosen] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(!!media?.matches);
    update();
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!visible || paused || reduced || (held && !chosen) || shots.length < 2) return;
    const timer = setTimeout(() => {
      setPrevious(index);
      setIndex((index + 1) % shots.length);
    }, ROTATE_MS);
    return () => clearTimeout(timer);
  }, [visible, index, held, chosen, paused, reduced, shots.length]);
  const current = shots[index];
  if (!current) return null;
  const source = SOURCE[current.source];
  return (
    <div
      ref={gallery}
      className={s.gallery}
      data-paused={paused || !visible || undefined}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <figure className={s.galleryStage}>
        {/* Keep the outgoing frame for the fade and preload only the next full-size image. */}
        {shots.map((shot, i) =>
          i === index || i === previous || (visible && i === (index + 1) % shots.length) ? (
            <span
              key={`${shot.src}-${i}`}
              className={s.galleryFrame}
              data-active={i === index || undefined}
              aria-hidden={i !== index}
            >
              <Image
                src={shot.src}
                alt={i === index ? shot.alt : ''}
                fill
                sizes="(max-width: 760px) 92vw, 40vw"
                priority={i === 0}
                unoptimized={shot.src.endsWith('.svg') || shot.src.startsWith('/api/')}
                style={focusStyle(shot)}
              />
            </span>
          ) : null,
        )}
        <span className={s.galleryShade} aria-hidden="true" />
        <figcaption className={s.galleryCaption} key={current.src} aria-live="polite">
          <span className={s.gallerySource}>
            <source.Icon size={14} /> {source.label}
          </span>
          {current.href ? (
            <a href={current.href} target="_blank" rel="noopener noreferrer">
              {current.caption}
            </a>
          ) : (
            <strong>{current.caption}</strong>
          )}
        </figcaption>
        <div className={s.yearsBadge}>
          <b>{years}</b>
          <span>Years of excellence</span>
        </div>
        {!reduced && shots.length > 1 && (
          <button
            type="button"
            className={s.galleryPause}
            aria-label={paused ? 'Play the photos' : 'Pause the photos'}
            aria-pressed={paused}
            onClick={() => {
              setChosen(true);
              setPaused((value) => !value);
            }}
          >
            {paused ? (
              <Play size={14} aria-hidden="true" />
            ) : (
              <Pause size={14} aria-hidden="true" />
            )}
          </button>
        )}
      </figure>
      {shots.length > 1 && (
        <div className={s.galleryThumbs} role="group" aria-label="Studio photos">
          {shots.map((shot, i) => (
            <button
              key={`${shot.src}-${i}`}
              type="button"
              className={s.galleryThumb}
              aria-pressed={i === index}
              aria-label={`Show photo ${i + 1}: ${shot.caption}`}
              onClick={() => selectPhoto(i)}
            >
              <Image
                src={shot.src}
                alt=""
                fill
                sizes="72px"
                unoptimized={shot.src.endsWith('.svg') || shot.src.startsWith('/api/')}
                style={focusStyle(shot)}
              />
            </button>
          ))}
        </div>
      )}
      <div className={s.socialCards} aria-label="Geez Squad online" role="group">
        <a
          className={s.instaCard}
          href={`https://www.instagram.com/${instagram}/`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className={s.instaHead}>
            <span className={s.storyRing} aria-hidden="true">
              <GeezMark size={44} />
            </span>
            <span className={s.instaWho}>
              <strong>@{instagram}</strong>
              <small>
                <InstagramGlyph size={13} /> Workouts, client wins & reels
              </small>
            </span>
            <span className={s.followPill}>Follow</span>
          </span>
          <span className={s.instaGrid} aria-hidden="true">
            {shots.slice(0, 3).map((shot, i) => (
              <span key={`${shot.src}-${i}`} className={s.instaCell}>
                <Image
                  src={shot.src}
                  alt=""
                  fill
                  sizes="120px"
                  unoptimized={shot.src.endsWith('.svg') || shot.src.startsWith('/api/')}
                />
                <Heart className={s.instaHeart} size={22} fill="currentColor" />
              </span>
            ))}
          </span>
        </a>
        <a className={s.mapCard} href={maps} target="_blank" rel="noopener noreferrer">
          <span className={s.mapArt} aria-hidden="true">
            <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">
              <rect width="160" height="90" className={s.mapLand} />
              <path d="M-5 62 C40 50 70 72 165 40" className={s.mapRoadMain} />
              <path d="M30 -5 L52 95 M108 -5 L96 95 M-5 22 L165 30" className={s.mapRoad} />
              <circle cx="128" cy="70" r="14" className={s.mapPark} />
            </svg>
            <span className={s.mapPin}>
              <MapPin size={26} fill="currentColor" />
            </span>
            <i className={s.mapPulse} />
          </span>
          <span className={s.cardText}>
            <strong>Find us on Google Maps</strong>
            <small>{area}</small>
          </span>
          <span className={s.cardGo}>
            Directions <ArrowUpRight size={15} aria-hidden="true" />
          </span>
        </a>
        <a className={s.reviewCard} href={reviews} target="_blank" rel="noopener noreferrer">
          <span className={s.googleBadge} aria-hidden="true">
            <GoogleGlyph size={26} />
          </span>
          <span className={s.cardText}>
            <strong>Google reviews</strong>
            <small>Read what members say, or leave yours</small>
          </span>
          <span className={s.googleBar} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className={s.cardGo}>
            Read reviews <ArrowUpRight size={15} aria-hidden="true" />
          </span>
        </a>
        {facebook && (
          <a className={s.fbCard} href={facebook} target="_blank" rel="noopener noreferrer">
            <span className={s.fbBadge} aria-hidden="true">
              <FacebookGlyph size={24} />
            </span>
            <span className={s.cardText}>
              <strong>Facebook</strong>
              <small>Studio news & events</small>
            </span>
            <span className={s.cardGo}>
              Like the page <ArrowUpRight size={15} aria-hidden="true" />
            </span>
          </a>
        )}
      </div>
    </div>
  );
}
