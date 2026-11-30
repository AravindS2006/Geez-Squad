/**
 * Which "install the app" path a browser supports. Pure, so it can be unit tested.
 *
 * - `android-inapp`: an app's built-in browser on Android (WhatsApp, Instagram, Facebook and
 *   other WebViews). These never offer install, so the visitor is sent to Chrome, where the
 *   one-tap Install button works.
 * - `android`: a real Android browser; it installs with one tap once it fires
 *   `beforeinstallprompt`, otherwise from its own menu.
 * - `ios-safari` / `ios-other`: iPhone and iPad install only from Safari's Share sheet.
 */
export type InstallPlatform = 'ios-safari' | 'ios-other' | 'android' | 'android-inapp' | 'desktop';

const IN_APP_BROWSER =
  /; wv\)|\bFBAN\/|\bFBAV\/|Instagram|\bLine\/|Snapchat|LinkedInApp|\bGSA\/|WhatsApp/;

export function installPlatform(
  userAgent: string,
  navigatorPlatform = '',
  maxTouchPoints = 0,
): InstallPlatform {
  const ios =
    /iPhone|iPad|iPod/.test(userAgent) || (navigatorPlatform === 'MacIntel' && maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent) ? 'ios-other' : 'ios-safari';
  if (!/Android/.test(userAgent)) return 'desktop';
  return IN_APP_BROWSER.test(userAgent) ? 'android-inapp' : 'android';
}

/**
 * An Android intent link that opens `href` in Chrome. If Chrome is missing, Android opens the
 * same page in the default browser instead.
 */
export function chromeIntentUrl(href: string): string {
  const url = new URL(href);
  return (
    `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.slice(0, -1)};` +
    `package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.href)};end`
  );
}
