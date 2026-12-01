import { describe, expect, it } from 'vitest';
import {
  androidBrowser,
  chromeIntentUrl,
  installInChrome,
  installPlatform,
  installsRealApp,
  installSteps,
  mayPromptInstall,
} from '@/lib/install-platform';

const chrome =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const webView =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';
const instagram = `${chrome} Instagram 350.0.0.0.0 Android`;
const iphoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const iphoneChrome =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';

describe('installPlatform', () => {
  it('tells real Android browsers from in-app browsers that cannot install', () => {
    expect(installPlatform(chrome)).toBe('android');
    expect(installPlatform(webView)).toBe('android-inapp');
    expect(installPlatform(instagram)).toBe('android-inapp');
  });
  it('keeps the iPhone Safari and desktop paths', () => {
    expect(installPlatform(iphoneSafari)).toBe('ios-safari');
    expect(installPlatform(iphoneChrome)).toBe('ios-other');
    expect(installPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(
      'ios-safari',
    );
    expect(installPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0')).toBe(
      'desktop',
    );
  });
});

describe('chromeIntentUrl', () => {
  it('reopens the same page in Chrome and falls back to it in the default browser', () => {
    expect(chromeIntentUrl('https://geez.example/login?next=%2Fapp')).toBe(
      'intent://geez.example/login?next=%2Fapp#Intent;scheme=https;package=com.android.chrome;' +
        'S.browser_fallback_url=https%3A%2F%2Fgeez.example%2Flogin%3Fnext%3D%252Fapp;end',
    );
  });
});

describe('androidBrowser and installSteps', () => {
  const samsung =
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36';
  const firefox = 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0';
  it('tells Brave (same user agent as Chrome) apart by navigator.brave', () => {
    expect(androidBrowser(chrome)).toBe('chrome');
    expect(androidBrowser(chrome, true)).toBe('brave');
    expect(androidBrowser(samsung)).toBe('samsung');
    expect(androidBrowser(firefox)).toBe('firefox');
  });
  it("names each browser's own menu item, steering Chrome away from Create shortcut", () => {
    expect(installSteps('samsung').item).toMatch(/Add page to/);
    expect(installSteps('chrome').item).toMatch(/Install app/);
    expect(installSteps('chrome').item).toMatch(/not Create shortcut/);
  });
  it("does not mistake phone makers' Chromium browsers for Chrome", () => {
    const mi = `${chrome} XiaoMi/MiuiBrowser/14.10.0-gn`;
    const vivo = `${chrome} VivoBrowser/14.4.0.0`;
    const oppo = `${chrome} HeyTapBrowser/45.11.4.1`;
    const uc = `${chrome} UCBrowser/13.4.0.1306`;
    for (const agent of [mi, vivo, oppo, uc]) expect(androidBrowser(agent), agent).toBe('other');
  });
});

describe('installsRealApp and installInChrome', () => {
  it('installs here only where the browser makes an app without a badge', () => {
    expect(installsRealApp('chrome')).toBe(true);
    expect(installsRealApp('samsung')).toBe(true);
    for (const browser of ['brave', 'edge', 'firefox', 'opera', 'other'] as const)
      expect(installsRealApp(browser), browser).toBe(false);
  });
  it('sends only in-app browsers (which cannot install) to Chrome; Brave installs where it is', () => {
    expect(installInChrome('android-inapp')).toBe(true);
    expect(installInChrome('android')).toBe(false);
    expect(installInChrome('desktop')).toBe(false);
    expect(installInChrome('ios-safari')).toBe(false);
    expect(installInChrome('ios-other')).toBe(false);
  });
  it('waits for the install popup only where the browser can offer it', () => {
    for (const browser of ['chrome', 'samsung', 'brave', 'edge', 'opera', 'other'] as const)
      expect(mayPromptInstall('android', browser), browser).toBe(true);
    expect(mayPromptInstall('desktop', 'brave')).toBe(true);
    expect(mayPromptInstall('android', 'firefox')).toBe(false);
    expect(mayPromptInstall('desktop', 'safari')).toBe(false);
    expect(mayPromptInstall('ios-safari', 'other')).toBe(false);
    expect(mayPromptInstall('android-inapp', 'chrome')).toBe(false);
  });
  it("names Brave, Edge, Firefox and Opera's own menus, and desktop and Mac Safari steps", () => {
    expect(installSteps('brave').menu).toMatch(/Brave/);
    expect(installSteps('edge').item).toMatch(/Add to phone/);
    expect(installSteps('firefox').item).toMatch(/Add app to Home screen/);
    expect(installSteps('opera').menu).toMatch(/Opera/);
    expect(installSteps('safari', 'desktop').item).toMatch(/Add to Dock/);
    expect(installSteps('brave', 'desktop').menu).toMatch(/address bar/);
  });
  it('tells desktop Edge and Mac Safari apart from Chrome', () => {
    const edge =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
    const macSafari =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
    const macChrome =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    expect(androidBrowser(edge)).toBe('edge');
    expect(androidBrowser(macSafari)).toBe('safari');
    expect(androidBrowser(macChrome)).toBe('chrome');
  });
});
