import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LaunchBoxSearch } from '../../src/main/plugins/implementations/launchbox/launchbox-search';

test('LaunchBox normalizes titles and resolves deduplicated platform mappings', () => {
  const search = new LaunchBoxSearch({ title: '  A\t Game ', platform: 'NES' });
  assert.equal(LaunchBoxSearch.normalizeTitle(' A\n GAME '), 'a game');
  assert.equal(search.normalizedTitle, 'a game');
  assert.deepEqual(search.normalizedPlatforms, ['nes', 'nintendoentertainmentsystem']);
  assert.equal(LaunchBoxSearch.normalizePlatform('Nintendo - NES'), 'nintendones');
});

test('LaunchBox search criteria ignore empty normalized names and duplicate aliases', () => {
  const search = new LaunchBoxSearch({ title: 'Game', platform: 'NES' }, undefined, {
    nes: ['N.E.S.', '---', 'Nintendo NES', 'Nintendo-NES']
  });
  assert.deepEqual(search.normalizedPlatforms, ['nes', 'nintendones']);
  assert.deepEqual(new LaunchBoxSearch({ title: 'Game', platform: '---' }).normalizedPlatforms, []);
});
