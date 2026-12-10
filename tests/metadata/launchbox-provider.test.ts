import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LaunchBoxGame } from '../../src/main/plugins/implementations/launchbox/launchbox-game';
import { LaunchBox } from '../../src/main/plugins/implementations/launchbox/launchbox';
import type { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';

function createProvider(repository: Pick<LaunchBoxDatabase, 'search' | 'getGame'>): LaunchBox {
  const unused = (): never => assert.fail('Metadata retrieval must not refresh the catalogue');
  return new LaunchBox(
    { ...repository, write: unused, status: unused, refreshInfo: unused },
    { download: unused },
    { read: unused }
  );
}

test('LaunchBox searches the published catalogue and retrieves complete metadata', () => {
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
  const provider = createProvider({
    search: (query, system) => {
      assert.equal(query, 'Game');
      assert.equal(system, 'NES');
      return [
        { id: game.id, title: game.title, platform: game.platform, released: game.released, slug: null }
      ];
    },
    getGame: (id) => (id === game.id ? game : null)
  });
  assert.deepEqual(provider.getCandidate('17'), {
    title: 'Original',
    description: 'Game description',
    released: '1992-03-01',
    developer: 'Studio',
    publisher: 'Publisher',
    genre: 'Action',
    providerSlug: null
  });
  game = { ...game, title: 'Updated' };
  assert.equal(provider.getCandidate('17')?.title, 'Updated');
  assert.deepEqual(provider.search({ query: 'Game', system: 'NES' }), [
    { id: '17', title: 'Updated', platform: 'NES', released: '1992-03-01', slug: null }
  ]);
  for (const id of ['0', '017', '1e1', '999', '9007199254740992']) {
    assert.equal(provider.getCandidate(id), null);
  }
});

test('LaunchBox returns no candidates for an empty search result or unknown ID', () => {
  const provider = createProvider({
    search: () => [],
    getGame: () => null
  });
  assert.deepEqual(provider.search({ query: 'Missing', system: 'NES' }), []);
  assert.equal(provider.getCandidate('42'), null);
});
