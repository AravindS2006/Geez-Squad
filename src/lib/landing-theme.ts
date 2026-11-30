/** The landing page's two looks: the studio's black, and the white theme. */
export type LandingTheme = 'dark' | 'light';

/** Cookie that remembers the visitor's landing theme, read on the server so nothing flashes. */
export const LANDING_THEME_COOKIE = 'geez-landing-theme';

/** White is the default; the studio's black look only when the visitor chose it. */
export function landingTheme(value: string | undefined | null): LandingTheme {
  return value === 'dark' ? 'dark' : 'light';
}
