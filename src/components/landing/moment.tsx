'use client';
/**
 * Brand moment context for the landing page. The server renders the studio's moment
 * (Asia/Kolkata); after hydration the visitor's own time zone takes over, and the moment
 * refreshes every minute so the logo follows the day while the page stays open.
 */
import { createContext, useContext, useEffect, useId, useState } from 'react';
import { brandMoment, STUDIO_TIME_ZONE, type BrandMoment } from '@/lib/brand-moments';
import s from './landing.module.css';

const MomentContext = createContext<{ moment: BrandMoment; clock: string } | null>(null);

export function MomentProvider({
  initial,
  override,
  children,
}: {
  initial: BrandMoment;
  override: string | null;
  children: React.ReactNode;
}) {
  const [moment, setMoment] = useState(initial);
  const [clock, setClock] = useState('');
  useEffect(() => {
    let zone = STUDIO_TIME_ZONE;
    try {
      zone = Intl.DateTimeFormat().resolvedOptions().timeZone || STUDIO_TIME_ZONE;
    } catch {
      // Older browsers: keep the studio zone.
    }
    const update = () => {
      const now = new Date();
      setMoment(brandMoment(now, zone, override));
      setClock(
        new Intl.DateTimeFormat(undefined, {
          timeZone: zone,
          hour: 'numeric',
          minute: '2-digit',
        }).format(now),
      );
    };
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [override]);
  return (
    <MomentContext.Provider value={{ moment, clock }}>
      <div
        className={s.landing}
        data-daypart={moment.dayPart}
        data-event={moment.event?.id ?? undefined}
      >
        {children}
      </div>
    </MomentContext.Provider>
  );
}

function useMomentState() {
  const value = useContext(MomentContext);
  if (!value) throw new Error('useMoment must be used inside MomentProvider');
  return value;
}
export function useMoment() {
  return useMomentState().moment;
}
/** Friendly label for an IANA zone: India shows IST, elsewhere the city name. */
export function zoneLabel(zone: string) {
  if (zone === 'Asia/Kolkata' || zone === 'Asia/Calcutta') return 'IST · India';
  if (zone === 'UTC' || zone === 'Etc/UTC') return 'UTC';
  return `${zone.split('/').pop()!.replace(/_/g, ' ')} time`;
}

/** The Geez Squad mark (same G geometry as public/icon.svg) dressed for the moment. */
export function AdaptiveMark({ size = 40 }: { size?: number }) {
  const moment = useMoment();
  const accessory = moment.event?.accessory;
  const gradient = `gz-mark-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg
      className={s.mark}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={`Geez Squad logo, ${moment.event ? moment.event.name : moment.dayPart} edition`}
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" className={s.markStopA} />
          <stop offset="100%" className={s.markStopB} />
        </linearGradient>
        <clipPath id={`${gradient}-tile`}>
          <rect width="64" height="64" rx="15" />
        </clipPath>
      </defs>
      <rect width="64" height="64" rx="15" className={s.markTile} />
      {(!accessory ||
        accessory === 'confetti' ||
        accessory === 'splash' ||
        accessory === 'star') && (
        <rect
          y="53"
          width="64"
          height="11"
          fill={`url(#${gradient})`}
          clipPath={`url(#${gradient}-tile)`}
          className={s.markSky}
        />
      )}
      {moment.dayPart === 'night' && !accessory && (
        <g className={s.markStars}>
          <circle cx="12" cy="13" r="1.4" />
          <circle cx="20" cy="8" r="1" />
          <circle cx="53" cy="50" r="1.2" />
        </g>
      )}
      <path
        d="M37.47 16.96A16 16 0 1 0 48 32H33"
        fill="none"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={s.markG}
      />
      <circle cx="45.11" cy="22.82" r="4" className={s.markDot} />
      {accessory === 'diya' && (
        <g className={s.markAccessory}>
          <path d="M40 54h18c-1 5-5 7-9 7s-8-2-9-7z" className={s.accGold} />
          <path className={s.accFlame} d="M49 45c2 3 3 5 3 6.5a3 3 0 0 1-6 0c0-1.5 1-3.5 3-6.5z" />
        </g>
      )}
      {accessory === 'confetti' && (
        <g className={s.markConfetti}>
          <rect x="8" y="8" width="4" height="4" rx="1" className={s.accGold} />
          <rect x="52" y="10" width="4" height="4" rx="1" className={s.accViolet} />
          <rect x="10" y="50" width="3" height="3" rx="1" className={s.accCoral} />
          <rect x="50" y="52" width="4" height="4" rx="1" className={s.accLime} />
        </g>
      )}
      {accessory === 'tricolor' && (
        <g className={s.markAccessory}>
          <rect x="6" y="54" width="17" height="4" rx="2" className={s.accSaffron} />
          <rect x="23.5" y="54" width="17" height="4" rx="2" className={s.accWhite} />
          <rect x="41" y="54" width="17" height="4" rx="2" className={s.accGreen} />
        </g>
      )}
      {accessory === 'pot' && (
        <g className={s.markAccessory}>
          <path d="M44 50h14l-2 10H46z" className={s.accSaffron} />
          <path d="M46 46q5-5 10 0" fill="none" strokeWidth="2" className={s.accStroke} />
        </g>
      )}
      {accessory === 'star' && (
        <path
          className={`${s.markAccessory} ${s.accGold}`}
          d="M50 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z"
        />
      )}
      {(accessory === 'bloom' || accessory === 'lotus') && (
        <g className={s.markAccessory}>
          <ellipse cx="50" cy="54" rx="3" ry="6" className={s.accViolet} />
          <ellipse
            cx="50"
            cy="54"
            rx="3"
            ry="6"
            transform="rotate(50 50 56)"
            className={s.accViolet}
          />
          <ellipse
            cx="50"
            cy="54"
            rx="3"
            ry="6"
            transform="rotate(-50 50 56)"
            className={s.accViolet}
          />
        </g>
      )}
      {accessory === 'splash' && (
        <g className={s.markConfetti}>
          <circle cx="10" cy="10" r="4" className={s.accCoral} />
          <circle cx="54" cy="12" r="3" className={s.accLime} />
          <circle cx="52" cy="54" r="4" className={s.accViolet} />
          <circle cx="11" cy="53" r="3" className={s.accGold} />
        </g>
      )}
      {accessory === 'heart' && (
        <path
          className={`${s.markAccessory} ${s.accCoral}`}
          d="M50 60s-8-5-8-10a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 5-8 10-8 10z"
        />
      )}
    </svg>
  );
}

const PART_ICON: Record<BrandMoment['dayPart'], string> = {
  dawn: '🌅',
  morning: '☀️',
  afternoon: '🌤️',
  evening: '🌇',
  night: '🌙',
};

export function MomentRibbon() {
  const { moment, clock } = useMomentState();
  return (
    <div className={s.ribbon} role="status" aria-live="polite">
      <span className={s.ribbonIcon} aria-hidden="true">
        {moment.event ? '✨' : PART_ICON[moment.dayPart]}
      </span>
      <strong>{moment.greeting}</strong>
      <span className={s.ribbonText}>{moment.hint}</span>
      <span className={s.ribbonZone}>
        {clock ? `${clock} · ` : ''}
        {zoneLabel(moment.zone)}
      </span>
    </div>
  );
}
