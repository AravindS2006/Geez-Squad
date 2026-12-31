#!/usr/bin/env node
/**
 * Regenerates INDEX.json and MAP.md for this agent context pack.
 * Reads the repository only; writes just those two files in this folder.
 * Run after adding, moving or renaming source files:
 *   node agent-context/generate.mjs
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('./', import.meta.url));
const root = fileURLToPath(new URL('../', import.meta.url));
const ignored = new Set([
  'node_modules',
  '.git',
  '.next',
  'test-results',
  'playwright-report',
  '.opencode',
]);
const toRel = (full) => relative(root, full).split(sep).join('/');

async function walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found = [];
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(full)));
    else if (/\.(ts|tsx|css|mjs)$/.test(entry.name)) found.push(full);
  }
  return found;
}

const EXPORT_PATTERNS = [
  /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
  /export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g,
  /export\s+(?:type|interface|enum)\s+([A-Za-z_$][\w$]*)/g,
  /export\s+class\s+([A-Za-z_$][\w$]*)/g,
];

function exportsOf(source) {
  const names = new Set();
  for (const pattern of EXPORT_PATTERNS)
    for (const match of source.matchAll(pattern)) names.add(match[1]);
  for (const match of source.matchAll(/export\s*\{([^}]+)\}/g))
    for (const part of match[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name) names.add(name);
    }
  if (/export\s+default/.test(source)) names.add('default');
  return [...names].sort();
}

const kindOf = (path) =>
  path.startsWith('src/app/api/')
    ? 'api'
    : path.startsWith('src/app/')
      ? 'page'
      : path.startsWith('src/components/')
        ? 'component'
        : path.startsWith('src/lib/')
          ? 'lib'
          : 'other';

const AUTH_TOKENS = [
  'requireUser',
  'requireSessionUser',
  'requireStudio',
  'requireTraineeAccess',
  'requireClass',
  'requireParticipation',
  'requireCommunity',
  'requireNutritionAccess',
  'requireMemberCoaching',
  'checkOrigin',
];

const sourceFiles = (await walk(join(root, 'src'))).map(toRel).sort();
const files = {};
const api = {};
for (const path of sourceFiles) {
  const source = await readFile(join(root, path), 'utf8');
  files[path] = path.endsWith('.css')
    ? { kind: 'style', exports: [] }
    : { kind: kindOf(path), exports: exportsOf(source) };
  if (path.startsWith('src/app/api/') && path.endsWith('/route.ts')) {
    const route = '/' + path.slice('src/app/'.length).replace(/\/route\.ts$/, '');
    api[route] = {
      file: path,
      methods: [
        ...new Set(
          [...source.matchAll(/export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]),
        ),
      ],
      auth: AUTH_TOKENS.filter((token) => source.includes(token + '(')),
      parses: [
        ...new Set([...source.matchAll(/([A-Za-z_$][\w$]*)\s*\.parse\(/g)].map((m) => m[1])),
        ...(/z\.(?:object|string|number|array|enum|discriminatedUnion)\(/.test(source)
          ? ['z.* (inline)']
          : []),
      ].sort(),
      rateLimit: /rateLimit\(|localRateLimit\(/.test(source),
    };
  }
}

const models = {};
const schema = await readFile(join(root, 'prisma/schema.prisma'), 'utf8');
for (const match of schema.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
  const fields = [];
  const indexes = [];
  for (const raw of match[2].split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('@@')) {
      indexes.push(line);
      continue;
    }
    const field = line.match(/^(\w+)\s+([\w[\]]+\??)/);
    if (field) fields.push(`${field[1]} ${field[2]}`);
  }
  models[match[1]] = { fields, indexes };
}

const commit =
  spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).stdout?.trim() || 'unknown';

const stats = {
  sourceFiles: sourceFiles.length,
  apiRoutes: Object.keys(api).length,
  models: Object.keys(models).length,
};
const index = {
  project: 'geez-squad',
  commit,
  generatedBy: 'agent-context/generate.mjs',
  stats,
  files,
  api,
  models,
};

const groups = new Map();
for (const [path, info] of Object.entries(files)) {
  const group = path.split('/').slice(0, 2).join('/');
  if (!groups.has(group)) groups.set(group, []);
  groups.get(group).push([path, info]);
}
const lines = [
  '# Source map (generated)',
  '',
  `Commit \`${commit}\` - ${stats.sourceFiles} source files, ${stats.apiRoutes} API routes, ${stats.models} Prisma models.`,
  'Regenerate with `node agent-context/generate.mjs` after adding, moving or renaming files.',
  'For one file, prefer `node agent-context/query.mjs exports <name>` over reading this whole map.',
  '',
];
for (const [group, entries] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
  lines.push(`## ${group}`, '');
  for (const [path, info] of entries.sort(([a], [b]) => a.localeCompare(b)))
    lines.push(`- \`${path}\` - ${info.exports.join(', ') || '(no named exports)'}`);
  lines.push('');
}
if (process.argv.includes('--check')) {
  // A new commit alone does not change the source inventory.
  const previous = JSON.parse(await readFile(join(here, 'INDEX.json'), 'utf8'));
  const map = (await readFile(join(here, 'MAP.md'), 'utf8')).replaceAll('\r\n', '\n');
  if (
    JSON.stringify({ ...previous, commit }) !== JSON.stringify(index) ||
    map.replace(previous.commit, commit) !== lines.join('\n')
  ) {
    console.error('Stale context. Run node agent-context/generate.mjs');
    process.exitCode = 1;
  }
} else {
  await writeFile(join(here, 'INDEX.json'), JSON.stringify(index) + '\n');
  await writeFile(join(here, 'MAP.md'), lines.join('\n'));
}

console.log(
  `Indexed ${stats.sourceFiles} source files, ${stats.apiRoutes} API routes, ${stats.models} models at ${commit}.`,
);
