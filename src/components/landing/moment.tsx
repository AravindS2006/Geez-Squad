'use client';
/**
 * Brand moment context for the landing page. The server renders the studio's moment
 * (Asia/Kolkata); after hydration the visitor's own time zone takes over, and the moment
 * refreshes every minute so the logo follows the day while the page stays open.
 */
import { createContext, useContext, useEffect, useState } from 'react';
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
