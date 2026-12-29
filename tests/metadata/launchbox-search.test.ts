import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';

const game = {
  title: 'A Game',
  released: '',
  description: '',
  developer: '',
  publisher: '',
  genre: ''
};

test('LaunchBox searches original titles and ranks platform mappings case-insensitively', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-launchbox-search-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const database = new LaunchBoxDatabase(path.join(root, 'catalogue.sqlite'), sqliteTestAdapter);
  await database.write(
    [
      { ...game, id: 1, platform: 'Other' },
      { ...game, id: 2, platform: 'Nintendo Entertainment System' },
      { ...game, id: 3, platform: 'Nintendo-Entertainment-System' },
      { ...game, id: 4, platform: 'NES', title: 'A  Game' }
    ],
    { signal: new AbortController().signal, reportProgress: () => {} }
  );
  assert.deepEqual(
    database.search('  A GAME ', 'nes').map(({ id }) => id),
    [2, 1, 3]
  );
  assert.deepEqual(
    database.search('A  Game', 'nes').map(({ id }) => id),
    [4]
  );
});

test('LaunchBox ranks explicit aliases without merging distinct punctuation', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-launchbox-search-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const database = new LaunchBoxDatabase(
    path.join(root, 'catalogue.sqlite'),
    sqliteTestAdapter,
    undefined,
    () => ({ nes: ['N.E.S.', 'N.E.S.', 'Nintendo NES'] })
  );
  await database.write(
    [
      { ...game, id: 1, platform: 'Nintendo-NES' },
      { ...game, id: 2, platform: 'Nintendo NES' },
      { ...game, id: 3, platform: 'n.e.s.' }
    ],
    { signal: new AbortController().signal, reportProgress: () => {} }
  );
  assert.deepEqual(
    database.search('A Game', 'NES').map(({ id }) => id),
    [2, 3, 1]
  );
});

test('LaunchBox measures only its published catalogue and regular sidecars', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-launchbox-storage-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'catalogue.sqlite');
  const database = new LaunchBoxDatabase(file, sqliteTestAdapter);
  assert.equal(database.getCatalogueBytes(), 0);
  writeFileSync(file, Buffer.alloc(100));
  writeFileSync(`${file}-wal`, Buffer.alloc(20));
  writeFileSync(path.join(root, 'unrelated'), Buffer.alloc(999));
  assert.equal(database.getCatalogueBytes(), 120);
  mkdirSync(`${file}-shm`);
  assert.equal(database.getCatalogueBytes(), null);
});

test('LaunchBox clears only the published catalogue and refuses SQLite sidecars', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-launchbox-clear-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'catalogue.sqlite');
  const database = new LaunchBoxDatabase(file, sqliteTestAdapter);
  assert.equal(database.clearCatalogue(), false);
  writeFileSync(file, 'catalogue');
  writeFileSync(`${file}-wal`, 'journal');
  writeFileSync(path.join(root, 'unrelated'), 'keep');
  assert.throws(() => database.clearCatalogue(), /cannot be accessed safely/);
  assert.equal(database.getCatalogueBytes(), 16);
  rmSync(`${file}-wal`);
  assert.equal(database.clearCatalogue(), true);
  assert.equal(database.getCatalogueStatus(), 'missing');
  assert.equal(database.clearCatalogue(), false);
  assert.equal(readFileSync(path.join(root, 'unrelated'), 'utf8'), 'keep');
});
