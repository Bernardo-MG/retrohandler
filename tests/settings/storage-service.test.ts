import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { StorageService } from '../../src/main/settings/storage-service';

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

test('storage reports database and SQLite sidecar sizes without traversing directories', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'retrohandler-storage-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const database = path.join(root, 'library.sqlite');
  const service = new StorageService(
    database,
    path.join(root, 'settings.json'),
    {
      root,
      inspect: () => ({ cacheFiles: 0, cacheBytes: 0, reclaimableFiles: 0, reclaimableBytes: 0 }),
      cleanup: () => ({ removedFiles: 0, removedBytes: 0, failedFiles: 0 })
    },
    { getReferencedArtworkIds: () => new Set() },
    () => [
      {
        id: 'measured',
        name: 'Measured',
        getCatalogueBytes: () => 123,
        getCatalogueStatus: () => 'available',
        refreshCatalogue: async () => ({ count: 1 })
      },
      {
        id: 'unmeasured',
        name: 'Unmeasured',
        getCatalogueStatus: () => 'missing',
        refreshCatalogue: async () => ({ count: 0 })
      }
    ]
  );
  assert.deepEqual(service.inspect().providerCaches, [{ id: 'measured', name: 'Measured', bytes: 123 }]);
  assert.equal(service.inspect().databaseBytes, null);
  writeFileSync(database, Buffer.alloc(100));
  writeFileSync(`${database}-wal`, Buffer.alloc(20));
  writeFileSync(`${database}-shm`, Buffer.alloc(10));
  writeFileSync(`${database}-journal`, Buffer.alloc(5));
  writeFileSync(path.join(root, 'unrelated'), Buffer.alloc(999));
  assert.equal(service.inspect().databaseBytes, 135);
  rmSync(`${database}-wal`);
  assert.equal(service.inspect().databaseBytes, 115);
  mkdirSync(`${database}-wal`);
  assert.equal(service.inspect().databaseBytes, null);
});
