import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
mkdirSync('test-results', { recursive: true });
// GEEZ_TEST_PORT lets a second isolated server run beside one on the default port.
const port = process.env.GEEZ_TEST_PORT || '3000';
if (!/^\d{2,5}$/.test(port)) throw new Error('GEEZ_TEST_PORT must be a port number.');
const env = {
  ...process.env,
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${resolve('test-results/coaching-phase.db').replaceAll('\\', '/')}`,
  BETTER_AUTH_URL: `http://localhost:${port}`,
  BETTER_AUTH_SECRET: 'local-coaching-verification-only-2026-10-24',
  EMAIL_DELIVERY: 'test',
  GEEZ_MEAL_PHOTO_KEY: '',
  LIVEKIT_URL: '',
  LIVEKIT_API_KEY: '',
  LIVEKIT_API_SECRET: '',
  STRIPE_SECRET_KEY: '',
  STRIPE_WEBHOOK_SECRET: '',
  SMTP_HOST: '',
  SMTP_USER: '',
  SMTP_PASSWORD: '',
  RESEND_API_KEY: '',
  WHATSAPP_DELIVERY: '',
  WHATSAPP_ACCESS_TOKEN: '',
  COACH_AI_API_KEY: '',
  GOOGLE_CALENDAR_CLIENT_SECRET: '',
  MICROSOFT_CALENDAR_CLIENT_SECRET: '',
  CALENDAR_TOKEN_KEY: '',
  TEMP: resolve('test-results'),
  TMP: resolve('test-results'),
  LOG_LEVEL: 'error',
  // Disposable operator for the studio-request checks in the account suite.
  PLATFORM_OPERATOR_EMAILS: 'platform-operator@example.test',
};
function run(args) {
  const child = spawnSync(process.execPath, args, { env, stdio: 'inherit', windowsHide: true });
  if (child.status !== 0) process.exit(child.status ?? 1);
}
const action = process.argv[2];
if (action === 'build') {
  run(['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
  run(['node_modules/prisma/build/index.js', 'generate']);
  run(['scripts/prepare-assets.mjs']);
  run(['node_modules/next/dist/bin/next', 'build']);
} else if (action === 'dev')
  run(['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', port]);
else if (action === 'serve')
  run(['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', port]);
else if (action === 'e2e')
  run(['node_modules/@playwright/test/cli.js', 'test', '--workers=1', ...process.argv.slice(3)]);
else if (action === 'unit')
  run(['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2', ...process.argv.slice(3)]);
else {
  const scripts = {
    api: 'test-api',
    health: 'test-health-days',
    roles: 'test-studio-roles',
    studio: 'test-studio-operations',
    coaching: 'test-coaching-phase',
    next: 'test-next-phase',
    account: 'test-account-lifecycle',
    a11y: 'check-accessibility',
    screens: 'capture-screens',
    reports: 'test-community-reports',
    floor: 'test-showcase-floor',
  };
  if (!scripts[action])
    throw new Error(
      'Choose build, dev, serve, unit, api, roles, studio, coaching, next, account, reports, floor, screens, e2e, or a11y.',
    );
  run([`scripts/${scripts[action]}.mjs`]);
}
