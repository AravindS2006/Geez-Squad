'use client';
import { createContext, useContext, useEffect, useState } from 'react';
const TimeContext = createContext('UTC');
export function TimeProvider({ children }: { children: React.ReactNode }) {
  const [zone, setZone] = useState('UTC');
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  return <TimeContext.Provider value={zone}>{children}</TimeContext.Provider>;
}
const STUDIO_ZONES = new Set(['Asia/Kolkata', 'Asia/Calcutta']);
export function useTimeFormat() {
  const timeZone = useContext(TimeContext);
  return {
    timeZone,
    /** True when the viewer is outside India (online clients abroad). */
    abroad: timeZone !== 'UTC' && !STUDIO_ZONES.has(timeZone),
    /** The same instant in studio time, for clients abroad ("6:00 pm IST"); null in India. */
    studioTimeLabel: (value: string) =>
      timeZone === 'UTC' || STUDIO_ZONES.has(timeZone)
        ? null
        : `${new Date(value).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Kolkata',
          })} IST`,
    dateLabel: (value: string) =>
      new Date(value).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone }),
    timeLabel: (value: string) =>
      new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone }),
  };
}
