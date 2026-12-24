import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ContentMatch } from '../../src/domain/services/inspection-evidence';
import { bestAssignment } from '../../src/domain/services/content-assignment';

test('assignment prefers recomputed evidence without sacrificing matched entries', () => {
  const edges: ContentMatch[] = [
    { gameId: 1, contentId: 1, datEntryId: 1, algorithm: 'chd_sha1' },
    { gameId: 1, contentId: 2, datEntryId: 1, algorithm: 'crc32' },
    { gameId: 1, contentId: 3, datEntryId: 2, algorithm: 'sha1' }
  ];
  assert.deepEqual(
    bestAssignment(edges).map(({ contentId }) => contentId),
    [2, 3]
  );
  assert.deepEqual(
    bestAssignment([edges[0], edges[2]]).map(({ contentId }) => contentId),
    [1, 3]
  );
});
