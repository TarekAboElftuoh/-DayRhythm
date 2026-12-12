import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { TOMBSTONE_TTL_MS } from '../../components/dashboard/dayTaskPurge';

/** Runs the Android store's own schema and prune SQL, read from the Java source. */
const java = readFileSync(
  'native/android-webkit/app/src/main/java/app/dayrhythm/mobile/LocalSqliteStore.java',
  'utf8',
);

function javaString(start: string): string {
  const from = java.indexOf(start);
  const statement = java.slice(from, java.indexOf(';', from));
  return [...statement.matchAll(/"([^"]*)"/g)].map((m) => m[1]).join('');
}

const schema = javaString('"CREATE TABLE');
const prune = javaString('PRUNE_TOMBSTONES_SQL =');

describe('Android SQLite tombstone pruning', () => {
  it('keeps tombstones as long as the web task store does', () => {
    const factors = /TOMBSTONE_RETENTION_MS = ([\dL *]+);/.exec(java)?.[1] ?? '';
    const ms = factors.split('*').reduce((acc, f) => acc * Number(f.trim().replace('L', '')), 1);
    expect(ms).toBe(TOMBSTONE_TTL_MS);
  });

  it('drops only dated tombstones older than the cutoff', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(schema);
    const insert = db.prepare("INSERT INTO spirc_entities VALUES (?, 1, 1, 'c', ?, ?, '{}')");
    const cutoff = 10_000;
    insert.run('old-tombstone', cutoff - 1, 1);
    insert.run('edge-tombstone', cutoff, 1);
    insert.run('new-tombstone', cutoff + 1, 1);
    insert.run('undated-tombstone', 0, 1);
    insert.run('old-live', cutoff - 1, 0);

    db.prepare(prune).run(cutoff);

    const left = db.prepare('SELECT entity_id FROM spirc_entities ORDER BY entity_id').all();
    expect(left.map((r) => r.entity_id)).toEqual([
      'edge-tombstone',
      'new-tombstone',
      'old-live',
      'undated-tombstone',
    ]);
    db.close();
  });
});
