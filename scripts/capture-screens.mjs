// Capture only the local production build with disposable users. Keep images out of Git.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { browserCookies, createSignedInFixture } from './a11y-signed-in-fixture.mjs';

const base = process.env.BETTER_AUTH_URL;
if (
  !/^http:\/\/localhost:\d+$/.test(base ?? '') ||
  process.env.DATABASE_URL !==
    'file:' + resolve('test-results/coaching-phase.db').replaceAll('\\', '/') ||
  process.env.EMAIL_DELIVERY !== 'test'
)
  throw new Error('Run via local-coaching-check.mjs screens.');
const folder = 'test-results/screens';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
const db = new PrismaClient();
const rows = [];
const routes = {
  public: ['/', '/coaches', '/scan', '/login', '/invite', '/privacy', '/terms', '/demo'],
  owner:
    'dashboard members attendance classes memberships payments enquiries staff resources studio-details showcase site-traffic settings'.split(
      ' ',
    ),
  coach:
    'coaching floor clients sessions reports check-ins plans analytics practice feedback community messages'.split(
      ' ',
    ),
  trainee:
    'dashboard profile benefits sessions weekly plans practice analytics nutrition feedback community messages settings'.split(
      ' ',
    ),
};
let fixture;
try {
  for (const [role, views] of Object.entries(routes)) {
    if (role !== 'public' && !fixture) fixture = await createSignedInFixture(db, base);
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    if (fixture) await context.addCookies(browserCookies(fixture[role], base));
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    let errors = 0;
    page.on('pageerror', () => errors++);
    for (const view of views) {
      const path = role === 'public' ? view : '/app?view=' + view;
      for (const [width, height] of [
        [390, 844],
        [1440, 900],
      ]) {
        await page.setViewportSize({ width, height });
        errors = 0;
        const response = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        await page.evaluate(() => document.fonts.ready);
        const file = role + '-' + (view.replace('/', '') || 'home') + '-' + width + '.jpg';
        await page.screenshot({
          path: folder + '/' + file,
          quality: 80,
          animations: 'disabled',
          timeout: 15000,
        });
        const info = await page.evaluate(() => {
          const root = document.documentElement;
          const controls = [...document.querySelectorAll('button,a[href],input,select,textarea')]
            .map((el) => el.getBoundingClientRect())
            .filter(
              (r) =>
                r.width > 0 &&
                r.height > 0 &&
                r.top < innerHeight &&
                r.bottom > 0 &&
                r.left < innerWidth &&
                r.right > 0,
            );
          return {
            height: root.scrollHeight,
            overflow: root.scrollWidth - innerWidth,
            controls: controls.length,
            small: controls.filter((r) => Math.min(r.width, r.height) < 44).length,
            sections: document.querySelectorAll('main section').length,
          };
        });
        const row = {
          role,
          view,
          width,
          file,
          status: response?.status(),
          unexpectedRoute:
            view === '/invite'
              ? new URL(page.url()).pathname !== '/login'
              : page.url() !== base + path,
          errors,
          ...info,
        };
        rows.push(row);
        console.log(file, row.status, row.overflow, errors);
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  try {
    await fixture?.cleanup();
  } finally {
    await db.$disconnect();
    await writeFile(folder + '/summary.json', JSON.stringify(rows, null, 2) + '\n');
  }
}
if (rows.some((r) => r.status !== 200 || r.errors || r.overflow > 1 || r.unexpectedRoute))
  process.exitCode = 1;
