import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import type { LaunchBoxGame } from '../../src/main/plugins/implementations/launchbox/launchbox-types';
import { LaunchBox } from '../../src/main/plugins/implementations/launchbox/launchbox';
import { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';
import { HttpClient } from '../../src/main/components/http/http-client';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';

function fixture(t: TestContext, mappings?: () => Readonly<Record<string, readonly string[]>>) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'rh-launchbox-provider-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'launchbox.sqlite');
  const http = new HttpClient(() => assert.fail('Metadata retrieval must not refresh the catalogue'));
  const provider = new LaunchBox(file, http, undefined, mappings, sqliteTestAdapter);
  const database = new LaunchBoxDatabase(file, sqliteTestAdapter);
  const write = (games: LaunchBoxGame[]) =>
    database.write(games, { signal: new AbortController().signal, reportProgress: () => {} });
  return { provider, write };
}

test('LaunchBox searches the published catalogue and retrieves complete metadata', async (t) => {
  let game: LaunchBoxGame = {
    id: 17,
    title: 'Original',
    platform: 'NES',
    released: '1992-03-01',
    description: 'Game description',
    developer: 'Studio',
    publisher: 'Publisher',
    genre: 'Action'
  };
  const { provider, write } = fixture(t);
  await write([game]);
  assert.deepEqual(provider.getMetadata('17'), {
    title: 'Original',
    description: 'Game description',
    released: '1992-03-01',
    developer: 'Studio',
    publisher: 'Publisher',
    genre: 'Action',
    providerSlug: null,
    genres: ['action'],
    developers: ['Studio'],
    publishers: ['Publisher']
  });
  game = { ...game, title: 'Updated' };
  await write([game]);
  assert.equal(provider.getMetadata('17')?.title, 'Updated');
  assert.deepEqual(provider.search({ query: 'Updated', system: 'NES' }), [
    { id: '17', title: 'Updated', platform: 'NES', released: '1992-03-01', slug: null }
  ]);
  for (const id of ['0', '017', '1e1', '999', '9007199254740992']) {
    assert.equal(provider.getMetadata(id), null);
  }
});

test('LaunchBox returns no candidates for an empty search result or unknown ID', async (t) => {
  const { provider, write } = fixture(t);
  await write([
    {
      id: 17,
      title: 'Other',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    }
  ]);
  assert.deepEqual(provider.search({ query: 'Missing', system: 'NES' }), []);
  assert.equal(provider.getMetadata('42'), null);
});

test('LaunchBox uses current platform mappings without reconstructing the plugin', async (t) => {
  let mappings: Readonly<Record<string, readonly string[]>> = { nes: ['First'] };
  const { provider, write } = fixture(t, () => mappings);
  const game: LaunchBoxGame = {
    id: 1,
    title: 'Game',
    platform: 'First',
    released: '',
    description: '',
    developer: '',
    publisher: '',
    genre: ''
  };
  await write([game, { ...game, id: 2, platform: 'Second' }]);
  const request = { query: 'Game', system: 'NES' };
  assert.deepEqual(
    provider.search(request).map(({ id }) => id),
    ['1', '2']
  );
  mappings = { nes: ['Second'] };
  assert.deepEqual(
    provider.search(request).map(({ id }) => id),
    ['2', '1']
  );
});
