import assert from 'node:assert/strict';
import { test } from 'node:test';
import { romTitleTags } from '../../src/domain/services/rom-search-identity';

test('title tags distinguish known regions and revisions from subtitles', () => {
  assert.deepEqual(romTitleTags('Game (EU) (Rev 1) [!]'), {
    title: 'Game',
    region: 'Europe',
    revision: 'Rev 1'
  });
  assert.deepEqual(romTitleTags('Game (Subtitle)'), {
    title: 'Game (Subtitle)',
    region: undefined,
    revision: undefined
  });
  assert.deepEqual(romTitleTags('Game (region: Custom Territory)'), {
    title: 'Game',
    region: 'Custom Territory',
    revision: undefined
  });
});
