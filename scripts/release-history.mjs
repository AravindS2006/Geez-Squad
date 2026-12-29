import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkPostgresReadiness } from './postgres-readiness.mjs';

const dir = 'prisma/postgres/migrations';
function files() {
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((name) => ({ name, sql: readFileSync(`${dir}/${name}/migration.sql`) }));
}
export function validateAppend(base, source) {
  if (base.some((f, i) => source[i]?.name !== f.name || !f.sql.equals(source[i].sql)))
    throw Error('Branch must preserve master migration history in order.');
  const added = source.slice(base.length);
  for (const { sql } of added) {
    // Conservative lint. Environment reviewers must still inspect SQL at the pinned SHA.
    const statements = sql
      .toString()
      .replace(/--[^\n]*/g, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      !statements.length ||
      statements.some(
        (s) =>
          !/^(CREATE\s+(TABLE|(?:UNIQUE\s+)?INDEX)\s+|ALTER\s+TABLE\s+"?[\w]+"?\s+ADD\s+(COLUMN|CONSTRAINT)\s+)/i.test(
            s,
          ) || /\/\*|\$\$|\b(DROP|TRUNCATE|INSERT|SELECT|EXECUTE|FUNCTION|PROGRAM|COPY)\b/i.test(s),
      )
    )
      throw Error('Only reviewed additive table, column, constraint and index SQL is supported.');
  }
  return added;
}
function prepare() {
  // Read blobs, never follow symlinks, load branch scripts or use its Prisma configuration.
  const git = (...args) => execFileSync('git', ['-C', 'migration-source', ...args]);
  const source = git('ls-tree', '-r', '--name-only', 'HEAD', dir)
    .toString()
    .trim()
    .split('\n')
    .filter((path) => path !== dir + '/migration_lock.toml')
    .map((path) => {
      const match = /^prisma\/postgres\/migrations\/(\d{14}_[a-zA-Z0-9_]+)\/migration\.sql$/.exec(
        path,
      );
      if (!match) throw Error('Unexpected migration path');
      return { name: match[1], sql: git('show', 'HEAD:' + path) };
    });
  for (const { name, sql } of validateAppend(files(), source)) {
    mkdirSync(dir + '/' + name);
    writeFileSync(dir + '/' + name + '/migration.sql', sql, { flag: 'wx' });
  }
}
// Prisma accepts the same SQL checked out with LF or CRLF. Never normalize
// arbitrary whitespace, comments, or changes to the statements themselves.
function checksumMatches(sql, checksum) {
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
  if (digest(sql) === checksum) return true;
  const text = sql.toString('utf8');
  if (!Buffer.from(text).equals(sql)) return false;
  const lf = text.replaceAll('\r\n', '\n');
  return digest(lf) === checksum || digest(lf.replaceAll('\n', '\r\n')) === checksum;
}

function publicName(name) {
  return /^\d{14}_[a-zA-Z0-9_]{1,180}$/.test(name) ? name : '[unrecognized migration name]';
}

export function pending(files, rows) {
  // started_at is not a migration identity. Match the ledger by name, but
  // still require the complete applied prefix before allowing new SQL.
  const byName = new Map(files.map((file) => [file.name, file]));
  const applied = new Set();
  const issues = [];
  for (const row of rows) {
    const name = row.migration_name;
    const label = publicName(name);
    const file = byName.get(name);
    if (!row.finished_at) issues.push('Unfinished migration: ' + label);
    if (applied.has(name)) issues.push('Duplicate ledger entry: ' + label);
    if (!file) issues.push('Applied migration missing from selected branch: ' + label);
    else if (!checksumMatches(file.sql, row.checksum))
      issues.push('SQL checksum mismatch: ' + label);
    applied.add(name);
  }
  const gap = files.slice(0, applied.size).find((file) => !applied.has(file.name));
  if (gap && !issues.length)
    issues.push('Missing earlier migration in database: ' + publicName(gap.name));
  if (issues.length) {
    throw Error(
      'Migration preflight stopped before deploy. ' +
        issues.join('; ') +
        '. Compare the selected branch and staging or production ledger securely. See docs/DEPLOYMENT.md.',
    );
  }
  return files.slice(applied.size).map((f) => f.name);
}
async function release() {
  if (!process.env.DIRECT_URL || !process.env.DATABASE_URL)
    throw Error('Missing environment database credentials.');
  const { PrismaClient } = await import('@prisma/client');
  const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
  let rows;
  try {
    const [table] =
      await db.$queryRaw`SELECT to_regclass('"_prisma_migrations"') IS NOT NULL AS present`;
    rows = table.present
      ? await db.$queryRaw`SELECT migration_name,checksum,finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`
      : [];
  } catch {
    throw Error('Could not read migration history. Check the environment connection.');
  } finally {
    await db.$disconnect();
  }
  const migrations = files();
  let names;
  try {
    names = pending(migrations, rows);
  } catch (error) {
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        '### Migration preflight failed\n\n' + error.message + '\n',
      );
    throw error;
  }
  const report = (message) => {
    console.log(message);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n\n');
  };
  report(
    'Applied: ' +
      (migrations
        .slice(0, rows.length)
        .map((f) => f.name)
        .join(', ') || 'none'),
  );
  report('Pending: ' + (names.join(', ') || 'none'));
  if (process.env.APPLY !== 'true') return;
  if (
    spawnSync(process.execPath, ['scripts/postgres.mjs', 'migrate'], { stdio: 'ignore' }).status !==
    0
  )
    throw Error('Deployment failed. Inspect migration history securely.');
  const status = checkPostgresReadiness();
  if (!status.ok) throw Error(status.message);
  report(status.message);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'prepare') prepare();
  else if (process.argv[2] === 'release') await release();
  else throw Error('Specify prepare or release.');
}
