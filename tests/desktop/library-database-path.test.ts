import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { resolveLibraryDatabasePath } from '../../src/main/desktop/library-database-path';

function fixture(run: (root: string) => void): void {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-database-path-'));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('new installations and manually renamed libraries use retrohandler.sqlite', () =>
  fixture((root) => {
    const target = path.join(root, 'retrohandler.sqlite');
    assert.equal(resolveLibraryDatabasePath(root), target);
    assert.deepEqual(readdirSync(root), []);
    const previous = path.join(root, 'library.sqlite');
    writeFileSync(previous, 'existing library');
    assert.throws(() => resolveLibraryDatabasePath(root), /Previous library database files remain/);
    assert.deepEqual(readdirSync(root), ['library.sqlite']);
    renameSync(previous, target);
    assert.equal(resolveLibraryDatabasePath(root), target);
    assert.equal(readFileSync(target, 'utf8'), 'existing library');
  }));

test('an old library is never ignored or overwritten when both filenames exist', () =>
  fixture((root) => {
    const previous = path.join(root, 'library.sqlite');
    const target = path.join(root, 'retrohandler.sqlite');
    writeFileSync(previous, 'old library');
    writeFileSync(target, 'new library');
    assert.throws(() => resolveLibraryDatabasePath(root), /Previous library database files remain/);
    assert.equal(readFileSync(previous, 'utf8'), 'old library');
    assert.equal(readFileSync(target, 'utf8'), 'new library');
  }));

for (const suffix of ['-wal', '-shm', '-journal']) {
  test(`old SQLite ${suffix} files prevent silent library replacement`, () =>
    fixture((root) => {
      const name = `library.sqlite${suffix}`;
      writeFileSync(path.join(root, name), 'sidecar');
      assert.throws(() => resolveLibraryDatabasePath(root), /Previous library database files remain/);
      assert.deepEqual(readdirSync(root), [name]);
      assert.equal(readFileSync(path.join(root, name), 'utf8'), 'sidecar');
    }));
}
