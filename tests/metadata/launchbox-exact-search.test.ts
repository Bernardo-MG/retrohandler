import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';

test('automatic metadata lookup matches exact titles and mapped platforms and exposes ambiguity', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'rh-launchbox-exact-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const database = new LaunchBoxDatabase(path.join(root, 'catalogue.sqlite'), sqliteTestAdapter);
  const game = {
    title: 'Game',
    platform: 'Nintendo Entertainment System',
    released: '',
    description: '',
    developer: '',
    publisher: '',
    genre: ''
  };
  const control = { signal: new AbortController().signal, reportProgress: () => {} };
  await database.write(
    [
      { ...game, id: 1, platform: 'Other' },
      { ...game, id: 2, title: 'Game 2' },
      { ...game, id: 3 },
      { ...game, id: 4, title: 'A%_!' }
    ],
    control
  );
  assert.deepEqual(
    database.search('GAME', 'nes', true).map(({ id }) => id),
    [3]
  );
  assert.deepEqual(database.search('Game', 'snes', true), []);
  assert.deepEqual(database.search('Gam', 'nes', true), []);
  assert.deepEqual(
    database.search('A%_!', 'nes', true).map(({ id }) => id),
    [4]
  );
  assert.ok(database.search('Game', 'nes').length > 1);
  await database.write(
    [
      { ...game, id: 3 },
      { ...game, id: 5 },
      { ...game, id: 6 }
    ],
    control
  );
  assert.deepEqual(
    database.search('Game', 'nes', true).map(({ id }) => id),
    [3, 5]
  );
});
