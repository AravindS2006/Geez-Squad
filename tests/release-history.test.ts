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
