import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CollectionSelection, type CollectionDetailState } from '../../src/renderer/app/collection-selection';

function openRelease(): CollectionDetailState {
  return {
    ...CollectionSelection.emptyDetail(),
    detail: {
      romId: 'open',
      systemId: 'nes',
      entryName: 'game.nes',
      title: 'Game',
      version: null,
      description: null,
      releaseDate: null,
      maxPlayers: null,
      genres: [],
      regions: [],
      languages: [],
      developers: [],
      publishers: []
    },
    artworks: [{ type: 'boxart', filename: 'cover.png' }],
    candidates: [{ type: 'logo', filename: 'logo.png', title: 'Game' }]
  };
}

test('removing the open release clears its complete detail state', () => {
  assert.deepEqual(
    CollectionSelection.afterRemoval(openRelease(), ['other', 'open']),
    CollectionSelection.emptyDetail()
  );
});

test('removing unrelated releases preserves the open release and its edits', () => {
  const state = openRelease();
  assert.equal(CollectionSelection.afterRemoval(state, ['other']), state);
});

test('removing releases without an open detail preserves the empty state', () => {
  const state = CollectionSelection.emptyDetail();
  assert.equal(CollectionSelection.afterRemoval(state, ['other']), state);
});
