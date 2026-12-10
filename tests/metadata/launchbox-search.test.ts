import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';

test('LaunchBox normalizes titles and resolves deduplicated platform mappings', () => {
  const search = LaunchBoxDatabase.searchCriteria('  A\t Game ', 'NES');
  assert.equal(search.normalizedTitle, 'a game');
  assert.deepEqual(search.normalizedPlatforms, ['nes', 'nintendoentertainmentsystem']);
});

test('LaunchBox search criteria ignore empty normalized names and duplicate aliases', () => {
  const search = LaunchBoxDatabase.searchCriteria('Game', 'NES', undefined, {
    nes: ['N.E.S.', '---', 'Nintendo NES', 'Nintendo-NES']
  });
  assert.deepEqual(search.normalizedPlatforms, ['nes', 'nintendones']);
  assert.deepEqual(LaunchBoxDatabase.searchCriteria('Game', '---').normalizedPlatforms, []);
});
