import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LibrarySelection, type RomDetailState } from '../../src/renderer/library/library-selection';

function openRelease(): RomDetailState {
  return {
    ...LibrarySelection.emptyDetail(),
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
    LibrarySelection.afterRemoval(openRelease(), ['other', 'open']),
    LibrarySelection.emptyDetail()
  );
});

test('removing unrelated releases preserves the open release and its edits', () => {
  const state = openRelease();
  assert.equal(LibrarySelection.afterRemoval(state, ['other']), state);
});

test('removing releases without an open detail preserves the empty state', () => {
  const state = LibrarySelection.emptyDetail();
  assert.equal(LibrarySelection.afterRemoval(state, ['other']), state);
});

test('changing the artwork search title clears candidates while preserving other details', () => {
  const state = openRelease();
  const updated = LibrarySelection.withMetadata(state, { ...state.detail!, title: 'New title' });
  assert.deepEqual(updated.candidates, []);
  assert.equal(updated.artworks, state.artworks);
  assert.equal(updated.detail?.title, 'New title');
});

test('editing unrelated metadata preserves artwork candidates', () => {
  const state = openRelease();
  const updated = LibrarySelection.withMetadata(state, { ...state.detail!, description: 'Description' });
  assert.equal(updated.candidates, state.candidates);
});

test('artwork search results only apply to the matching release, system and title', () => {
  const state = openRelease();
  const searched = state.detail!;
  const candidates = [{ type: 'logo' as const, filename: 'new.png', title: 'Game' }];
  assert.equal(LibrarySelection.withCandidates(state, searched, candidates).candidates, candidates);
  for (const detail of [
    { ...searched, romId: 'other' },
    { ...searched, systemId: 'snes' },
    { ...searched, title: 'Other title' }
  ]) {
    assert.equal(LibrarySelection.withCandidates(state, detail, candidates), state);
  }
  const closed = LibrarySelection.emptyDetail();
  assert.equal(LibrarySelection.withCandidates(closed, searched, candidates), closed);
});
