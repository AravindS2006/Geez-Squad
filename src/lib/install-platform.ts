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
 * Which Android browser is showing the page, so the install steps name its own menu. Brave
 * reports a Chrome user agent and is told apart by `navigator.brave`.
 */
export type AndroidBrowser =
  'chrome' | 'brave' | 'samsung' | 'firefox' | 'edge' | 'opera' | 'other';

export function androidBrowser(userAgent: string, isBrave = false): AndroidBrowser {
  if (isBrave) return 'brave';
  if (/SamsungBrowser\//.test(userAgent)) return 'samsung';
  if (/Firefox\/|FxiOS/.test(userAgent)) return 'firefox';
  if (/EdgA\//.test(userAgent)) return 'edge';
  if (/OPR\/|Opera/.test(userAgent)) return 'opera';
  if (/Chrome\//.test(userAgent)) return 'chrome';
  return 'other';
}

/** The menu to open and the item to choose, in each browser's own words. */
export function installSteps(browser: AndroidBrowser): { menu: string; item: string } {
  switch (browser) {
    case 'brave':
      return { menu: 'Tap Brave’s ⋮ menu', item: 'Choose Add to Home screen, then Install' };
    case 'samsung':
      return { menu: 'Tap the ≡ menu at the bottom', item: 'Choose Add page to, then Home screen' };
    case 'firefox':
      return { menu: 'Tap Firefox’s ⋮ menu', item: 'Choose Install or Add app to Home screen' };
    default:
      return { menu: 'Tap the browser’s ⋮ menu', item: 'Choose Install app or Add to Home screen' };
  }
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
