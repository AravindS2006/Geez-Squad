/**
 * Which "install the app" path a browser supports. Pure, so it can be unit tested.
 *
 * - `android-inapp`: an app's built-in browser on Android (WhatsApp, Instagram, Facebook and
 *   other WebViews). These never offer install, so the visitor is sent to Chrome, where the
 *   one-tap Install button works.
 * - `android`: a real Android browser (Chrome, Samsung Internet, Brave, Edge, Firefox, Opera
 *   and the rest). It installs where it is: with one tap once it fires `beforeinstallprompt`,
 *   otherwise from its own menu. Chrome and Samsung Internet make a badge-free app
 *   (`installsRealApp`); the others add the app with a small browser badge.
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
 * Which browser is showing the page, so the install steps name its own menu. Brave reports a
 * Chrome user agent and is told apart by `navigator.brave`. Phone makers' own Chromium
 * browsers (Mi, Vivo, Oppo/Realme, Huawei) and UC, Yandex and DuckDuckGo also carry `Chrome/`
 * in their user agent but are not Chrome, so they count as `other`. `safari` is Safari on a
 * Mac (iPhones have their own platform paths).
 */
export type AndroidBrowser =
  'chrome' | 'brave' | 'samsung' | 'firefox' | 'edge' | 'opera' | 'safari' | 'other';

const OTHER_CHROMIUM =
  /MiuiBrowser|XiaoMi|VivoBrowser|HeyTapBrowser|OppoBrowser|RealmeBrowser|HuaweiBrowser|UCBrowser|UCWEB|YaBrowser|DuckDuckGo|Vivaldi/;

export function androidBrowser(userAgent: string, isBrave = false): AndroidBrowser {
  if (isBrave) return 'brave';
  if (/SamsungBrowser\//.test(userAgent)) return 'samsung';
  if (/Firefox\/|FxiOS/.test(userAgent)) return 'firefox';
  if (/EdgA\//.test(userAgent)) return 'edge';
  if (/OPR\/|Opera/.test(userAgent)) return 'opera';
  if (/Edg\//.test(userAgent)) return 'edge';
  if (OTHER_CHROMIUM.test(userAgent)) return 'other';
  if (/Chrome\//.test(userAgent)) return 'chrome';
  if (/Macintosh/.test(userAgent) && /Version\/[\d.]+.*Safari\//.test(userAgent)) return 'safari';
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
 * Whether the install card should send the visitor to Chrome instead of installing here. Only
 * an app's built-in browser (WhatsApp, Instagram), which cannot install at all. Every real
 * browser, Brave included, installs where it is.
 */
export function installInChrome(platform: InstallPlatform): boolean {
  return platform === 'android-inapp';
}

/**
 * Whether the browser may offer the one-tap install popup (`beforeinstallprompt`). Chromium
 * browsers do once the page qualifies; Firefox and Safari never do, so they get their menu
 * steps straight away instead of waiting for it.
 */
export function mayPromptInstall(platform: InstallPlatform, browser: AndroidBrowser): boolean {
  if (platform !== 'android' && platform !== 'desktop') return false;
  return browser !== 'firefox' && browser !== 'safari';
}

/** The menu to open and the item to choose, in each browser's own words. */
export function installSteps(
  browser: AndroidBrowser,
  platform: InstallPlatform = 'android',
): { menu: string; item: string } {
  if (platform === 'desktop')
    switch (browser) {
      case 'safari':
        return { menu: 'Open Safari’s File menu', item: 'Choose Add to Dock, then Add' };
      case 'firefox':
        return {
          menu: 'Firefox on a computer does not install web apps yet',
          item: 'Open this page in Chrome, Edge or Brave and choose Install Geez Squad',
        };
      default:
        return {
          menu: 'Click the install icon at the right end of the address bar, or open the browser menu',
          item: 'Choose Install Geez Squad (in some browsers it sits under Apps or Save and share)',
        };
    }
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
    case 'brave':
      return {
        menu: 'Tap Brave’s ⋮ menu',
        item: 'Choose Install app or Add to Home screen, then Install',
      };
    case 'edge':
      return { menu: 'Tap Edge’s ⋯ menu at the bottom', item: 'Choose Add to phone, then Install' };
    case 'firefox':
      return { menu: 'Tap Firefox’s ⋮ menu', item: 'Choose Add app to Home screen, then Add' };
    case 'opera':
      return { menu: 'Tap Opera’s ⋮ menu', item: 'Choose Add to Home screen, then Add' };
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
