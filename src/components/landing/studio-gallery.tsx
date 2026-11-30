'use client';
/**
 * "Who we are" gallery: a large photo that cross-fades through the studio's photos with a slow
 * Ken Burns drift, a strip of thumbnails to jump between them, a source badge (studio,
 * Instagram, Facebook, Google, Maps) on each, and live tiles that open the studio's Instagram,
 * Google Maps listing and reviews. Hovering or focusing holds the current photo; reduced motion
 * stops the rotation and the drift.
 */
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { MapPin, Pause, Play } from 'lucide-react';
import type { GallerySource, GalleryShot } from '@/lib/landing-content';
import { FacebookGlyph, GoogleGlyph, InstagramGlyph } from './social-icons';
import s from './landing.module.css';

const ROTATE_MS = 4200;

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
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(!!media?.matches);
    update();
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (held || paused || reduced || shots.length < 2) return;
    const timer = setInterval(() => setIndex((value) => (value + 1) % shots.length), ROTATE_MS);
    return () => clearInterval(timer);
  }, [held, paused, reduced, shots.length]);
  const current = shots[index];
  if (!current) return null;
  const source = SOURCE[current.source];
  return (
    <div
      className={s.gallery}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <figure className={s.galleryStage}>
        {shots.map((shot, i) => (
          <span
            key={shot.src}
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
              unoptimized={shot.src.endsWith('.svg')}
            />
          </span>
        ))}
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
            onClick={() => setPaused((value) => !value)}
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
              key={shot.src}
              type="button"
              className={s.galleryThumb}
              aria-pressed={i === index}
              aria-label={`Show photo ${i + 1}: ${shot.caption}`}
              onClick={() => setIndex(i)}
            >
              <Image
                src={shot.src}
                alt=""
                fill
                sizes="72px"
                unoptimized={shot.src.endsWith('.svg')}
              />
            </button>
          ))}
        </div>
      )}
      <ul className={s.socialTiles} aria-label="Geez Squad online">
        <li>
          <a
            href={`https://www.instagram.com/${instagram}/`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className={s.socialIcon} data-source="instagram">
              <InstagramGlyph size={20} />
            </span>
            <span>
              <strong>@{instagram}</strong>
              <small>Workouts, wins & reels</small>
            </span>
          </a>
        </li>
        <li>
          <a href={maps} target="_blank" rel="noopener noreferrer">
            <span className={s.socialIcon} data-source="maps">
              <MapPin size={20} aria-hidden="true" />
              <i className={s.mapPing} aria-hidden="true" />
            </span>
            <span>
              <strong>Google Maps</strong>
              <small>{area}</small>
            </span>
          </a>
        </li>
        <li>
          <a href={reviews} target="_blank" rel="noopener noreferrer">
            <span className={s.socialIcon} data-source="google">
              <GoogleGlyph size={20} />
            </span>
            <span>
              <strong>Google reviews</strong>
              <small>Read what members say</small>
            </span>
          </a>
        </li>
        {facebook && (
          <li>
            <a href={facebook} target="_blank" rel="noopener noreferrer">
              <span className={s.socialIcon} data-source="facebook">
                <FacebookGlyph size={20} />
              </span>
              <span>
                <strong>Facebook</strong>
                <small>Studio news & events</small>
              </span>
            </a>
          </li>
        )}
      </ul>
    </div>
  );
}
