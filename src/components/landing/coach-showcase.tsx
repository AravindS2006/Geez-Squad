'use client';
/**
 * Coach showcase: a branded poster mockup (photo, name, GEEZ SQUAD frame) that tilts
 * with the pointer, plus the coach's bio, specialties and social links. Coaches are
 * chosen with tabs; arrow keys move between them.
 */
import { useId, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { ArrowUpRight, Mail } from 'lucide-react';
import { coaches, studioInfo, type CoachProfile } from '@/lib/landing-content';
import { InstagramGlyph, WhatsAppGlyph, YouTubeGlyph } from './social-icons';
import s from './landing.module.css';

function subscribeMotion(change: () => void) {
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  media?.addEventListener('change', change);
  return () => media?.removeEventListener('change', change);
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function Portrait({ coach }: { coach: CoachProfile }) {
  if (coach.photo)
    return (
      <Image
        src={coach.photo}
        alt={`${coach.name}, ${coach.title}`}
        fill
        sizes="(max-width: 760px) 80vw, 360px"
        className={s.posterPhoto}
      />
    );
  return (
    <svg
      viewBox="0 0 240 300"
      className={s.posterSilhouette}
      role="img"
      aria-label="Coach portrait placeholder"
    >
      <circle cx="120" cy="104" r="46" />
      <path d="M30 300c4-70 42-112 90-112s86 42 90 112z" />
      <path d="M58 228l-26-38 18-10 26 30M182 228l26-38-18-10-26 30" className={s.posterArms} />
    </svg>
  );
}

function Poster({ coach }: { coach: CoachProfile }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const motion = useSyncExternalStore(
    subscribeMotion,
    () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );
  return (
    <div
      ref={ref}
      className={s.posterStage}
      onPointerMove={(event) => {
        if (!motion || event.pointerType !== 'mouse' || !ref.current) return;
        const box = ref.current.getBoundingClientRect();
        setTilt({
          x: ((event.clientY - box.top) / box.height - 0.5) * -10,
          y: ((event.clientX - box.left) / box.width - 0.5) * 12,
        });
      }}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
    >
      <div
        className={s.poster}
        data-accent={coach.accent}
        style={{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
      >
        <span className={s.posterWord} aria-hidden="true">
          GEEZ SQUAD
        </span>
        <div className={s.posterFrame}>
          <Portrait coach={coach} />
          <span className={s.posterInitials} aria-hidden="true">
            {initials(coach.name)}
          </span>
        </div>
        <div className={s.posterCaption}>
          <small>GEEZ SQUAD · COACH</small>
          <strong>{coach.name}</strong>
          <span>{coach.title}</span>
        </div>
        <div className={s.posterStats}>
          {coach.stats.map((stat) => (
            <span key={stat.label}>
              <b>{stat.value}</b>
              {stat.label}
            </span>
          ))}
        </div>
        {coach.sample && <span className={s.sampleTag}>Sample profile</span>}
      </div>
    </div>
  );
}

export function CoachShowcase() {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const coach = coaches[index];
  const move = (next: number) => {
    const wrapped = (next + coaches.length) % coaches.length;
    setIndex(wrapped);
    tabs.current[wrapped]?.focus();
  };
  const whatsapp = coach.whatsapp || studioInfo.whatsapp;
  return (
    <div className={s.coaches}>
      <div className={s.coachTabs} role="tablist" aria-label="Geez Squad coaches">
        {coaches.map((c, i) => (
          <button
            key={c.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            role="tab"
            id={`${id}-coach-${c.id}`}
            aria-selected={i === index}
            aria-controls={`${id}-coach-panel`}
            tabIndex={i === index ? 0 : -1}
            className={s.coachTab}
            data-accent={c.accent}
            onClick={() => setIndex(i)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault();
                move(i + 1);
              } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault();
                move(i - 1);
              }
            }}
          >
            <span className={s.coachTabAvatar} aria-hidden="true">
              {initials(c.name)}
            </span>
            <span>
              <strong>{c.name}</strong>
              <small>{c.title}</small>
            </span>
          </button>
        ))}
      </div>
      <div
        className={s.coachPanel}
        role="tabpanel"
        id={`${id}-coach-panel`}
        aria-labelledby={`${id}-coach-${coach.id}`}
      >
        <Poster coach={coach} key={coach.id} />
        <div className={s.coachBio}>
          <span className={s.eyebrow}>{coach.title}</span>
          <h3>{coach.name}</h3>
          <p>{coach.bio}</p>
          <ul className={s.chips} aria-label="Specialties">
            {coach.specialties.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className={s.socials}>
            {coach.instagram && (
              <a
                href={`https://www.instagram.com/${coach.instagram}/`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${coach.name} on Instagram (opens in a new tab)`}
              >
                <InstagramGlyph /> @{coach.instagram}
              </a>
            )}
            {whatsapp && (
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Message ${coach.name} on WhatsApp (opens in a new tab)`}
              >
                <WhatsAppGlyph /> WhatsApp
              </a>
            )}
            {coach.youtube && (
              <a
                href={coach.youtube}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${coach.name} on YouTube (opens in a new tab)`}
              >
                <YouTubeGlyph /> YouTube
              </a>
            )}
            {coach.email && (
              <a href={`mailto:${coach.email}`}>
                <Mail size={18} aria-hidden="true" /> Email
              </a>
            )}
          </div>
          <a className={s.ctaPrimary} href="/login">
            Book 1-on-1 with {coach.name}
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}
