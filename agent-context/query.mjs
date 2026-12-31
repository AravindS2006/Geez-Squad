#!/usr/bin/env node
/**
 * Compact retrieval for agents: answer a question from INDEX.json without reading the repo.
 * Usage:
 *   node agent-context/query.mjs brief "<task in your own words>"
 *   node agent-context/query.mjs find <regex>            file paths and exports
 *   node agent-context/query.mjs exports <file substring>
 *   node agent-context/query.mjs route <path substring>  API auth, schemas and rate limits
 *   node agent-context/query.mjs model <name substring>  Prisma fields and indexes
 *   node agent-context/query.mjs stats
 */
import { readFile } from 'node:fs/promises';

const index = JSON.parse(await readFile(new URL('./INDEX.json', import.meta.url), 'utf8'));
const [command, ...rest] = process.argv.slice(2);
const text = rest.join(' ').trim();

const usage = `Geez Squad context query
  brief "<task>"        what to read for a task (start here)
  find <regex>          files whose path or export matches
  exports <file>        exports of matching files
  route <path>          API route auth, parsed schemas, rate limits
  model <name>          Prisma model fields and indexes
  stats                 index size and commit`;

const matcher = (() => {
  try {
    const regex = new RegExp(text, 'i');
    return (value) => regex.test(value);
  } catch {
    const lower = text.toLowerCase();
    return (value) => value.toLowerCase().includes(lower);
  }
})();

const TOPICS = [
  {
    match: /landing|trial|showcase|visitor|enquir|directory|hero|assistant/i,
    read: [
      'docs/REVAMP.md',
      'src/app/page.tsx',
      'src/components/landing/trial.tsx',
      'src/app/api/trials/route.ts',
      'tests/e2e/trial-request.spec.ts',
      'tests/e2e/landing-compact.spec.ts',
    ],
    rules: [
      'Keep discovery public. Check the trial request and WhatsApp paths separately. A request is not a confirmed slot.',
    ],
  },
  {
    match: /logbook|studio floor|mobility|reassessment/i,
    read: [
      'docs/GEEZ_CLIENT_PLAN.md',
      'src/components/studio-floor.tsx',
      'src/components/coach-logbook.tsx',
      'src/app/api/studio-floor/route.ts',
      'tests/e2e/mobility-comparison.spec.ts',
    ],
    rules: [
      'Keep online sessions distinct from visits. Check assignment, pain, first assessment and same-day retest states.',
    ],
  },
  {
    match: /message|voice note|private chat/i,
    read: [
      'src/components/messages.tsx',
      'src/app/api/messages/route.ts',
      'tests/e2e/voice-note.spec.ts',
    ],
    rules: [
      'Verify both directions, late replies, reassignment and playback after access ends. Admin status alone does not grant private chat.',
    ],
  },
  {
    match: /api|route|endpoint|handler|request|response|status|webhook|cron/i,
    read: ['agent-context/API.md', 'src/lib/security.ts', 'src/lib/studio-access.ts'],
    rules: [
      'For private handlers check requireUser first. Confirm public, webhook and job contracts separately. Studio scope with requireStudio(admin|coach, studioId); trainee scope with requireTraineeAccess or participation.',
      'Use readJson for JSON (origin + 16 KB cap) and checkOrigin for binary bodies; rateLimit before expensive work; return safeError(error).',
      'Scope every id by the session studio/user; never trust studioId, ownerId or role from the body. Audit mutations with AuditEvent.',
    ],
  },
  {
    match: /auth|session|login|signin|signup|origin|csrf|cookie|password|invite/i,
    read: [
      'agent-context/SECURITY.md',
      'src/lib/auth.ts',
      'src/lib/security.ts',
      'src/lib/origins.ts',
    ],
    rules: [
      'Sensitive mutations use requireUser({ freshSession: true }); the cookie cache is only for the metrics heartbeat.',
      'Never widen trustedOrigins with wildcards; preview hosts come from VERCEL_URL/VERCEL_BRANCH_URL only when VERCEL_ENV=preview.',
      'Email ownership matters: verification gates invites and reset; do not bypass it.',
    ],
  },
  {
    match:
      /\bpose|camera|\breps?\b|\bcount(ing|s|ed)?\b|mediapipe|landmark|workout|exercise|\bform correction|calibrat/i,
    read: [
      'agent-context/PROJECT.md',
      'src/lib/pose-engine.ts',
      'src/lib/exercise-profiles.ts',
      'src/lib/pose-continuity.ts',
    ],
    rules: [
      'Only observed frames count. Display smoothing/overlay output never feeds measurement. One inference in flight; close every bitmap.',
      'Stop only tracks you own; in a live class analyze the LiveKit local track, never open a second camera.',
      'Do not claim accuracy from unit tests: physical validation is a separate, open gate.',
    ],
  },
  {
    match: /schema|prisma|migration|model|database|sqlite|postgres|column|index/i,
    read: ['agent-context/DATA.md', 'prisma/schema.prisma', 'docs/DEPLOYMENT.md'],
    rules: [
      'Additive change only, with a paired SQLite + PostgreSQL migration of the same timestamped name.',
      'Never edit an applied migration, run prisma migrate reset or db push, or edit the generated prisma/postgres/schema.prisma.',
      'Regenerate the client after a schema change, then typecheck.',
    ],
  },
  {
    match:
      /\b(ui|ux)\b|component|css|layout|responsive|mobile|phone|desktop|accessib|style|theme|redesign|revamp|navigation/i,
    read: [
      'docs/REVAMP.md',
      'src/app/tokens.css',
      'src/components/ui.tsx',
      'src/components/workspace.tsx',
      'scripts/capture-screens.mjs',
    ],
    rules: [
      'Use tokens and existing primitives; edit the owning CSS module, not a global override.',
      'Keep contain sizing, safe areas, 44 px controls, visible focus and stable video DOM nodes. Verify phone, desktop and short landscape.',
    ],
  },
  {
    match: /test|verify|lint|typecheck|format|build|\bci\b|playwright|vitest|check/i,
    read: ['agent-context/WORKFLOW.md', 'docs/VERIFICATION.md'],
    rules: [
      'Fastest relevant check first, then the project command. Use the pinned runtime when PATH node is older than 22.22.',
      'Never change a test to hide a real failure. Add a regression test for a bug fix.',
    ],
  },
  {
    match: /deploy|\benv\b|vercel|production|secret|neon|livekit|stripe|email|smtp|resend/i,
    read: [
      'agent-context/SECURITY.md',
      'agent-context/WORKFLOW.md',
      'docs/DEPLOYMENT.md',
      'docs/OPERATIONS.md',
    ],
    rules: [
      'Never print, copy or commit environment values. Check a key by presence only.',
      'Production is PostgreSQL on Vercel; migrations use DIRECT_URL. Do not weaken deployment protection or previews for a test.',
    ],
  },
  {
    match: /studio|member|membership|booking|class|reception|coach|trainee|pay|term/i,
    read: ['agent-context/PROJECT.md', 'src/lib/studio-access.ts', 'src/lib/member-access.ts'],
    rules: [
      'One studio per account. Access is studio-scoped from the database, never from job titles or client state.',
      'Membership participation needs an accepted Membership, an active member and an active term for the session day.',
    ],
  },
  {
    match: /nutrition|meal|food|calorie|diet|journal/i,
    read: ['agent-context/PROJECT.md', 'src/lib/nutrition-access.ts', 'src/lib/food-model.ts'],
    rules: [
      'Nutrition is private by default: a coach reads it only when the member shares it. Every read rechecks studio and assignment.',
      'Coaches may log meals for assigned members (loggedById) but never edit the member’s own entries.',
    ],
  },
  {
    match: /report|weekly|session feedback/i,
    read: ['src/lib/report-server.ts', 'src/lib/session-report.ts', 'tests/session-report.test.ts'],
    rules: [
      'Load reports only through report-server.ts so scope is applied; trainees see their own, managers see their class.',
      'Calories are labeled MET estimates, never measurements. Corrections override measured counts without deleting the original.',
    ],
  },
];

function brief() {
  const lower = text.toLowerCase();
  const topics = TOPICS.filter((topic) => topic.match.test(lower));
  console.log(`# Task brief: ${text || '(no task)'}\n`);
  if (!topics.length)
    console.log('No specific topic matched. Start with agent-context/SKILL.md.\n');
  const files = Object.keys(index.files);
  const stop = new Set([
    'api',
    'route',
    'new',
    'add',
    'the',
    'for',
    'and',
    'with',
    'from',
    'into',
    'use',
    'using',
    'make',
    'update',
    'fix',
    'bug',
    'change',
    'feature',
    'page',
    'file',
    'code',
    'test',
    'tests',
    'work',
    'working',
  ]);
  const words = [
    ...new Set(lower.split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !stop.has(word))),
  ];
  const candidates = files
    .map((path) => [path, words.filter((word) => path.toLowerCase().includes(word)).length])
    .filter(([, hits]) => hits > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([path]) => path);
  topics.forEach((topic, number) => {
    console.log(`## ${number + 1}. Read, in order`);
    topic.read.forEach((path, position) => console.log(`  ${position + 1}. ${path}`));
    console.log('Rules:');
    for (const rule of topic.rules) console.log(`  - ${rule}`);
    console.log('');
  });
  if (candidates.length) {
    console.log('## Candidate source files (narrow with query.mjs find before reading)');
    for (const path of candidates)
      console.log(`  - ${path} :: ${index.files[path].exports.join(', ')}`);
  } else console.log('No source file name matched; use `find` with a symbol or domain word.');
}

if (!command) console.log(usage);
else if (command === 'brief') brief();
else if (command === 'stats') console.log(`commit ${index.commit}\n${JSON.stringify(index.stats)}`);
else if (command === 'find') {
  for (const [path, info] of Object.entries(index.files))
    if (matcher(path) || info.exports.some((name) => matcher(name)))
      console.log(`${path} :: ${info.exports.join(', ')}`);
} else if (command === 'exports') {
  for (const [path, info] of Object.entries(index.files))
    if (path.toLowerCase().includes(text.toLowerCase()))
      console.log(`${path}\n  ${info.exports.join(', ') || '(no named exports)'}`);
} else if (command === 'route') {
  for (const [route, info] of Object.entries(index.api))
    if (route.toLowerCase().includes(text.toLowerCase()))
      console.log(
        `${route} [${info.methods.join(', ')}]\n  file: ${info.file}\n  auth: ${info.auth.join(', ') || '(none detected)'}\n  parses: ${info.parses.join(', ') || '(none detected)'}\n  rate limited: ${info.rateLimit}`,
      );
} else if (command === 'model') {
  for (const [name, info] of Object.entries(index.models))
    if (name.toLowerCase().includes(text.toLowerCase())) {
      console.log(`${name} (${info.fields.length} fields)`);
      for (const field of info.fields) console.log(`  ${field}`);
      for (const line of info.indexes) console.log(`  ${line}`);
    }
} else console.log(usage);
