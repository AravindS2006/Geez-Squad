'use client';
/**
 * Brand moment context for the landing page. The server renders the studio's moment
 * (Asia/Kolkata); after hydration the visitor's own time zone takes over, and the moment
 * refreshes every minute so the logo follows the day while the page stays open.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { brandMoment, STUDIO_TIME_ZONE, type BrandMoment } from '@/lib/brand-moments';
import { LANDING_THEME_COOKIE, type LandingTheme } from '@/lib/landing-theme';
import s from './landing.module.css';

const MomentContext = createContext<{
  moment: BrandMoment;
  clock: string;
  theme: LandingTheme;
  setTheme: (theme: LandingTheme) => void;
} | null>(null);

export function MomentProvider({
  initial,
  override,
  initialTheme = 'light',
  children,
}: {
  initial: BrandMoment;
  override: string | null;
  initialTheme?: LandingTheme;
  children: React.ReactNode;
}) {
  const [moment, setMoment] = useState(initial);
  const [clock, setClock] = useState('');
  const [theme, setThemeState] = useState<LandingTheme>(initialTheme);
  const setTheme = useCallback((next: LandingTheme) => {
    setThemeState(next);
    // A per-visitor convenience: one year, this site only, never sent anywhere else.
    document.cookie = `${LANDING_THEME_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, []);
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
    <MomentContext.Provider value={{ moment, clock, theme, setTheme }}>
      <div
        className={s.landing}
        data-theme={theme}
        data-landing-theme={theme}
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

/** Switches the landing page between the studio's black look and the white theme. */
export function ThemeToggle() {
  const { theme, setTheme } = useMomentState();
  const light = theme === 'light';
  return (
    <button
      type="button"
      className={s.themeToggle}
      aria-label={light ? 'Switch to the dark theme' : 'Switch to the white theme'}
      aria-pressed={light}
      title={light ? 'Dark theme' : 'White theme'}
      onClick={() => setTheme(light ? 'dark' : 'light')}
    >
      {light ? (
        <Moon key="moon" size={18} aria-hidden="true" />
      ) : (
        <Sun key="sun" size={18} aria-hidden="true" />
      )}
    </button>
  );
}

export function useLandingTheme() {
  return useMomentState().theme;
}
