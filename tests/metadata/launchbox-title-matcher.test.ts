import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LaunchBoxTitleMatcher } from '../../src/main/plugins/implementations/launchbox/launchbox-title-matcher';

test('LaunchBox ranks normalized exact titles and matching platforms first', () => {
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

test('LaunchBox returns at most twenty candidates ordered by title and ID for equal scores', () => {
  const matcher = new LaunchBoxTitleMatcher({ title: 'Game', platform: 'NES' });
  const candidates = Array.from({ length: 25 }, (_, index) => ({
    id: 25 - index,
    title: 'Game',
    platform: 'NES',
    released: ''
  }));
  assert.deepEqual(
    matcher.rank(candidates).map(({ id }) => id),
    Array.from({ length: 20 }, (_, i) => i + 1)
  );
  assert.deepEqual(matcher.rank([]), []);
});

test('LaunchBox uses title ordering and ID to resolve equally ranked candidates', () => {
  const matcher = new LaunchBoxTitleMatcher({ title: 'Unknown', platform: 'NES' });
  const candidates = [
    { id: 3, title: 'Beta', platform: 'NES', released: '' },
    { id: 5, title: 'Alpha', platform: 'NES', released: '' },
    { id: 1, title: 'Alpha', platform: 'NES', released: '' },
    { id: 2, title: 'Aardvark', platform: 'Other', released: '' }
  ];
  assert.deepEqual(
    matcher.rank(candidates).map(({ id }) => id),
    [1, 5, 3, 2]
  );
  assert.deepEqual(
    candidates.map(({ id }) => id),
    [3, 5, 1, 2]
  );
});
