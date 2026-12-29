import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { pending, validateAppend } from '../scripts/release-history.mjs';
const first = { name: 'first', sql: Buffer.from('CREATE TABLE "One" (id TEXT);') };
const second = { name: 'second', sql: Buffer.from('ALTER TABLE "One" ADD COLUMN "notes" TEXT;') };
const row = {
  migration_name: 'first',
  finished_at: new Date(),
  checksum: createHash('sha256').update(first.sql).digest('hex'),
};
it('accepts only a matching ordered prefix', () => {
  expect(validateAppend([first], [first, second])).toEqual([second]);
  expect(pending([first, second], [row])).toEqual(['second']);
  expect(pending([first], [row])).toEqual([]);
  expect(() => validateAppend([first], [second])).toThrow();
  expect(() => validateAppend([first], [])).toThrow();
  for (const change of [{ checksum: 'bad' }, { finished_at: null }, { migration_name: 'other' }])
    expect(() => pending([first], [{ ...row, ...change }])).toThrow();
});
it.each([
  'DROP TABLE "One";',
  'DELETE FROM "One";',
  'ALTER TABLE "One" ADD COLUMN c TEXT, DROP COLUMN id;',
  'CREATE TABLE x AS SELECT 1;',
])('rejects %s', (sql) => {
  expect(() => validateAppend([], [{ name: 'new', sql: Buffer.from(sql) }])).toThrow();
});

const base = {
  name: '20261216110000_reception',
  sql: Buffer.from('CREATE TABLE "Test" (\n  id TEXT\n);\n'),
};
const later = { ...second, name: '20261216120000_weekly_meals' };
function applied(file: typeof base) {
  return {
    migration_name: file.name,
    finished_at: new Date(),
    checksum: createHash('sha256').update(file.sql).digest('hex'),
  };
}
it('accepts LF and CRLF checkouts in both directions, without ignoring SQL edits', () => {
  const windows = { ...base, sql: Buffer.from(base.sql.toString().replaceAll('\n', '\r\n')) };
  expect(pending([base, later], [applied(windows)])).toEqual([later.name]);
  expect(pending([windows], [applied(base)])).toEqual([]);
  expect(() =>
    pending(
      [base],
      [applied({ ...base, sql: Buffer.concat([base.sql, Buffer.from('-- edited')]) })],
    ),
  ).toThrow('SQL checksum mismatch: ' + base.name);
});
it('matches finished rows by name and rejects a hole in the applied prefix', () => {
  expect(pending([base, later, second], [applied(later), applied(base)])).toEqual([second.name]);
  expect(() => pending([base, later], [applied(later)])).toThrow(
    'Missing earlier migration in database: ' + base.name,
  );
});
it('identifies unfinished, duplicate and absent migrations without logging raw ledger values', () => {
  const entry = applied(base);
  expect(() => pending([base], [{ ...entry, finished_at: null }])).toThrow(
    'Unfinished migration: ' + base.name,
  );
  expect(() => pending([base], [entry, entry])).toThrow('Duplicate ledger entry: ' + base.name);
  expect(() => pending([], [entry])).toThrow(
    'Applied migration missing from selected branch: ' + base.name,
  );
  expect(() =>
    pending([], [{ ...entry, migration_name: 'private@example.test\n::warning::secret' }]),
  ).toThrow(/^(?!.*private)(?!.*secret).*unrecognized migration name.*$/);
});
