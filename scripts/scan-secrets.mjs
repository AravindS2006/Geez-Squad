import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const files = spawnSync(process.execPath, ['scripts/check-public-files.mjs'], {
  stdio: 'inherit',
  windowsHide: true,
});
if (files.status !== 0) process.exit(files.status ?? 1);
const localScanner = resolve(
  '.vercel/security-tools',
  process.platform === 'win32' ? 'gitleaks.exe' : 'gitleaks',
);
const scanner = process.env.GITLEAKS_BIN || (existsSync(localScanner) ? localScanner : 'gitleaks');
const result = spawnSync(
  scanner,
  ['git', '--redact=100', '--no-banner', '--log-opts=--all --full-history -m', '.'],
  { stdio: 'inherit', windowsHide: true },
);
// Claude Code cloud sessions cannot install Gitleaks, and every pull request runs the pinned,
// checksum-verified Gitleaks scan in CI. There, and only when the scanner is missing, the
// local scan warns instead of blocking. Findings still block wherever Gitleaks runs.
const cloudSession = Boolean(process.env.CLAUDE_CODE_REMOTE);
if (result.error && cloudSession) {
  console.warn(
    'Secret scan skipped: Gitleaks is not installed in this cloud session. The pull request CI job runs it.',
  );
  process.exitCode = 0;
} else {
  if (result.error)
    console.error(
      'Secret scan unavailable. Install Gitleaks or set GITLEAKS_BIN; the push is blocked.',
    );
  process.exitCode = result.status ?? 1;
}
