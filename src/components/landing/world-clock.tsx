'use client';
/**
 * Train from anywhere: live clocks for the cities the studio coaches online, each showing
 * when the studio's coaching hours fall in that city. The visitor's own zone is detected
 * and listed first when it is not one of them.
 */
import { useEffect, useState } from 'react';
import {
  CLIENT_CITIES,
  formatTime,
  isStudioOpen,
  studioWindowInZone,
  zoneCity,
} from '@/lib/studio-time';
import { AssistantButton } from '@/components/assistant/assistant';
import { useVisitorZone } from '@/components/use-visitor-zone';
import s from './landing.module.css';

export function WorldClock({
  openHour,
  closeHour,
  initialNow,
}: {
  openHour: number;
  closeHour: number;
  initialNow: string;
}) {
  const [now, setNow] = useState(() => new Date(initialNow));
  const zone = useVisitorZone();
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const cities = [
    ...(zone &&
    !CLIENT_CITIES.some(
      (city) => city.zone === zone || (city.id === 'chennai' && zone === 'Asia/Calcutta'),
    )
      ? [{ id: 'you', city: zoneCity(zone), country: 'Your time', zone, flag: '📍' }]
      : []),
    ...CLIENT_CITIES,
  ];
  const open = isStudioOpen(now, openHour, closeHour);
  return (
    <div className={s.clockWrap}>
      <p className={s.clockStatus} role="status">
        <span className={open ? s.liveDot : s.offDot} aria-hidden="true" />
        {open ? 'Coaches are on the floor right now' : 'The studio is closed right now'} · Chennai{' '}
        {formatTime(now, 'Asia/Kolkata')}
      </p>
      <ul className={s.clockGrid} aria-label="Coaching hours around the world">
        {cities.map((city) => {
          const mine = zone === city.zone || (city.id === 'chennai' && zone === 'Asia/Calcutta');
          return (
            <li key={city.id} className={s.clockCard} data-mine={mine ? 'true' : undefined}>
              <span className={s.clockFlag} aria-hidden="true">
                {city.flag}
              </span>
              <span className={s.clockCity}>
                <strong>{city.city}</strong>
                <small>{mine ? 'You are here' : city.country}</small>
              </span>
              <span className={s.clockTime}>{formatTime(now, city.zone)}</span>
              <span className={s.clockWindow}>
                Coaching {studioWindowInZone(now, city.zone, openHour, closeHour)}
              </span>
            </li>
          );
        })}
      </ul>
      <AssistantButton className={s.ctaLime} preset={{ intent: 'demo', place: 'online' }}>
        Book an online trial in your time zone
      </AssistantButton>
    </div>
  );
}
