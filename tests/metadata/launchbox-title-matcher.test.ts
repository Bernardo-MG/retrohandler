import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LaunchBoxTitleMatcher } from '../../src/main/plugins/implementations/launchbox/launchbox-title-matcher';

test('LaunchBox uses the same normalized title for storage and ranking', () => {
  const matcher = new LaunchBoxTitleMatcher({ title: '  A\t Game ', platform: 'NES' });
  assert.equal(LaunchBoxTitleMatcher.normalizeTitle(' A\n GAME '), 'a game');
  assert.equal(matcher.normalizedTitle, 'a game');
  const candidates = [
    { id: 3, title: 'A Game 2', platform: 'NES', released: '' },
    { id: 2, title: 'A Game', platform: 'Other', released: '' },
    { id: 1, title: 'A Game', platform: 'NES', released: '1990' }
  ];
  assert.deepEqual(matcher.rank(candidates), [
    { ...candidates[2], slug: null },
    { ...candidates[1], slug: null },
    { ...candidates[0], slug: null }
  ]);
  assert.deepEqual(
    candidates.map(({ id }) => id),
    [3, 2, 1]
  );
});
