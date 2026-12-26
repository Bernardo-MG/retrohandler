import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StorageService } from '../../src/main/services/storage-service';

test('storage cleanup confirms eligibility and refreshes references before deleting', async () => {
  let references = new Set(['initial']);
  let eligible = 1;
  let confirmations = 0;
  let cleaned = 0;
  const service = new StorageService(
    'database',
    'settings',
    {
      root: 'artwork',
      inspect: () => ({ cacheFiles: 2, cacheBytes: 20, reclaimableFiles: eligible, reclaimableBytes: 10 }),
      cleanup: (ids) => {
        assert.deepEqual(ids, new Set(['new']));
        cleaned++;
        return { removedFiles: 1, removedBytes: 10, failedFiles: 0 };
      }
    },
    { getReferencedArtworkIds: () => references }
  );
  const empty = { removedFiles: 0, removedBytes: 0, failedFiles: 0 };
  assert.equal(service.inspect().artworkFiles, 2);
  assert.deepEqual(await service.cleanup(async () => false), empty);
  eligible = 0;
  assert.deepEqual(
    await service.cleanup(async () => {
      confirmations++;
      return true;
    }),
    empty
  );
  assert.equal(confirmations, 0);
  eligible = 1;
  assert.equal(
    (
      await service.cleanup(async (info) => {
        assert.equal(info.reclaimableFiles, 1);
        references = new Set(['new']);
        return true;
      })
    ).removedFiles,
    1
  );
  assert.equal(cleaned, 1);
});
