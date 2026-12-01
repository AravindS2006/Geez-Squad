/**
 * Which "install the app" path a browser supports. Pure, so it can be unit tested.
 *
 * - `android-inapp`: an app's built-in browser on Android (WhatsApp, Instagram, Facebook and
 *   other WebViews). These never offer install, so the visitor is sent to Chrome, where the
 *   one-tap Install button works.
 * - `android`: a real Android browser; it installs with one tap once it fires
 *   `beforeinstallprompt`, otherwise from its own menu. Only Chrome and Samsung Internet install
 *   a real app there (see `installsRealApp`); the others are sent to Chrome as well.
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
 * reports a Chrome user agent and is told apart by `navigator.brave`. Phone makers' own
 * Chromium browsers (Mi, Vivo, Oppo/Realme, Huawei) and UC, Yandex and DuckDuckGo also carry
 * `Chrome/` in their user agent but are not Chrome, so they count as `other`.
 */
export type AndroidBrowser =
  'chrome' | 'brave' | 'samsung' | 'firefox' | 'edge' | 'opera' | 'other';

const OTHER_CHROMIUM =
  /MiuiBrowser|XiaoMi|VivoBrowser|HeyTapBrowser|OppoBrowser|RealmeBrowser|HuaweiBrowser|UCBrowser|UCWEB|YaBrowser|DuckDuckGo|Vivaldi/;

export function androidBrowser(userAgent: string, isBrave = false): AndroidBrowser {
  if (isBrave) return 'brave';
  if (/SamsungBrowser\//.test(userAgent)) return 'samsung';
  if (/Firefox\/|FxiOS/.test(userAgent)) return 'firefox';
  if (/EdgA\//.test(userAgent)) return 'edge';
  if (/OPR\/|Opera/.test(userAgent)) return 'opera';
  if (OTHER_CHROMIUM.test(userAgent)) return 'other';
  if (/Chrome\//.test(userAgent)) return 'chrome';
  return 'other';
}

/**
 * Whether this Android browser installs Geez Squad as a real app (a WebAPK: its own icon,
 * cut to the phone's icon shape, with no browser badge). Only Chrome and Samsung Internet
 * do. Brave, Edge, Firefox, Opera and the rest only add a home-screen shortcut that carries
 * the browser's badge and shows the icon shrunk inside a plain plate.
 */
export function installsRealApp(browser: AndroidBrowser): boolean {
  return browser === 'chrome' || browser === 'samsung';
}

/**
 * Whether the install card should send the visitor to Chrome rather than install here: an
 * app's built-in browser cannot install at all, and a browser that only makes badged
 * shortcuts would not give an app-like icon.
 */
export function installInChrome(platform: InstallPlatform, browser: AndroidBrowser): boolean {
  return platform === 'android-inapp' || (platform === 'android' && !installsRealApp(browser));
}

/** The menu to open and the item to choose, in each browser's own words. */
export function installSteps(browser: AndroidBrowser): { menu: string; item: string } {
  switch (browser) {
    case 'samsung':
      return { menu: 'Tap the ≡ menu at the bottom', item: 'Choose Add page to, then Home screen' };
    case 'chrome':
      // Chrome's "Add to home screen" dialog also offers "Create shortcut", which makes a
      // badged shortcut instead of the app.
      return {
        menu: 'Tap Chrome’s ⋮ menu',
        item: 'Choose Install app. If it says Add to home screen, choose Install, not Create shortcut',
      };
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
