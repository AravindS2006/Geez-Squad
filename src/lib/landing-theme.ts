/** The landing page's two looks: the studio's black, and the white theme. */
export type LandingTheme = 'dark' | 'light';

/** Cookie that remembers the visitor's landing theme, read on the server so nothing flashes. */
export const LANDING_THEME_COOKIE = 'geez-landing-theme';

/** Anything but an explicit "light" keeps the studio's black look. */
export function landingTheme(value: string | undefined | null): LandingTheme {
  return value === 'light' ? 'light' : 'dark';
}
