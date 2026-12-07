import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LaunchBoxGame } from '../../src/main/contracts/persistence';
import { LaunchBoxProvider } from '../../src/main/plugins/implementations/launchbox/launchbox-provider';

test('LaunchBox metadata provider needs only read access and sees published catalogue changes', () => {
  let game: LaunchBoxGame = {
    id: 17,
    title: 'Original',
    platform: 'NES',
    released: '',
    description: '',
    developer: '',
    publisher: '',
    genre: ''
  };
  const provider = new LaunchBoxProvider({
    searchLaunchBox: (query, system) => {
      assert.equal(query, 'Game');
      assert.equal(system, 'NES');
      return [
        { id: game.id, title: game.title, platform: game.platform, released: game.released, slug: null }
      ];
    },
    getLaunchBoxGame: (id) => (id === game.id ? game : null)
  });
  assert.equal(provider.getCandidate('17')?.title, 'Original');
  game = { ...game, title: 'Updated' };
  assert.equal(provider.getCandidate('17')?.title, 'Updated');
  assert.deepEqual(provider.search({ query: 'Game', system: 'NES' }), [
    { id: '17', title: 'Updated', platform: 'NES', released: '', slug: null }
  ]);
  for (const id of ['0', '017', '1e1', '999', '9007199254740992']) {
    assert.equal(provider.getCandidate(id), null);
  }
  assert.equal('download' in provider, false);
  assert.equal('importFile' in provider, false);
});
