import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StorageInfo } from '../../src/contracts/settings/storage';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { defaultSettings } from '../../src/contracts/settings/default-settings';
import { ExportController } from '../../src/renderer/export/ExportController';
import { SettingsController } from '../../src/renderer/settings/SettingsController';
import { PreferencesController } from '../../src/renderer/settings/PreferencesController';

function statistics(...ids: string[]) {
  const counts = { romCount: 1, groupedRomCount: 0, gameCount: 0, fileCount: 1, bytes: 1 };
  return {
    total: { ...counts, romCount: ids.length, fileCount: ids.length, bytes: ids.length },
    systems: ids.map((systemId) => ({ ...counts, systemId }))
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test('export prepares current options automatically and reports completion', async () => {
  const generated: ExportOptions[] = [];
  const controller = new ExportController(
    {
      getLibraryStatistics: async () => statistics('nes'),
      listExporters: async () => assert.fail('Unexpected exporter listing'),
      chooseExportFolder: async () => '/export',
      prepareExport: async (exporterId, options) => {
        assert.equal(exporterId, 'retropie');
        generated.push(options);
        return { preparationId: 'prepared', exportableRoms: 1, skippedRoms: 1, warnings: [], collisions: [] };
      },
      runExport: async (id, selections) => {
        assert.equal(id, 'prepared');
        assert.deepEqual(selections, {});
        return { copied: 1, backups: ['backup'], warnings: ['Skipped game'], skippedRoms: 1 };
      },
      discardExport: async () => {}
    },
    'nes',
    defaultSettings().export
  );
  await controller.choose();
  controller.changeMapping('nes', 'NES / Arcade');
  await controller.run('snes');
  await controller.run('nes', 'other-exporter');
  assert.equal(generated.length, 0);
  await controller.run('nes');
  assert.deepEqual(generated[0].overrides, { nes: 'NES / Arcade' });
  assert.deepEqual(controller.getSnapshot().completed?.backups, ['backup']);
  assert.deepEqual(controller.getSnapshot().completed?.warnings, ['Skipped game']);
  assert.match(controller.getSnapshot().done, /1 ROMs skipped/);
});

const storage: StorageInfo = {
  databasePath: '/db',
  databaseBytes: 456,
  providerCaches: [],
  settingsPath: '/settings',
  artworkPath: '/artwork',
  artworkFiles: 3,
  artworkBytes: 123,
  reclaimableFiles: 1,
  reclaimableBytes: 10
};

test('artwork cleanup reports the result and refreshes storage', async () => {
  const controller = new SettingsController({
    clearMetadataCatalogue: async () => assert.fail('Unexpected catalogue cleanup'),
    openStorageFolder: async () => {},
    getStorageInfo: async () => storage,
    cleanupArtworkCache: async () => ({ removedFiles: 1, removedBytes: 10, failedFiles: 0 })
  });
  await controller.cleanup();
  assert.match(controller.getSnapshot().notice, /1 files removed/);
  assert.equal(controller.getSnapshot().storage, storage);
  assert.equal(controller.getSnapshot().busy, false);
});

test('stale storage responses are ignored', async () => {
  const pending = deferred<StorageInfo>();
  let requests = 0;
  const controller = new SettingsController({
    clearMetadataCatalogue: async () => assert.fail('Unexpected catalogue cleanup'),
    openStorageFolder: async () => {},
    getStorageInfo: () => (++requests === 1 ? pending.promise : Promise.resolve(storage)),
    cleanupArtworkCache: async () => ({ removedFiles: 0, removedBytes: 0, failedFiles: 0 })
  });
  const old = controller.refreshStorage();
  await controller.refreshStorage();
  pending.resolve({ ...storage, artworkFiles: 999 });
  await old;
  assert.equal(controller.getSnapshot().storage?.artworkFiles, 3);
});

test('preferences serialize export saves, accept saved snapshots and report failures', async () => {
  const errors: string[] = [];
  const initial = defaultSettings();
  const calls: string[] = [];
  const controller = new PreferencesController(
    {
      saveSettings: async (patch) => {
        assert.ok(patch.export);
        const value = patch.export;
        calls.push(value.destination);
        if (value.destination === '/failure') {
          throw new Error('disk error');
        }
        return { ...initial, export: value };
      }
    },
    initial,
    (error) => errors.push(error)
  );
  controller.rememberExport({ ...initial.export, destination: '/first' });
  controller.rememberExport({ ...initial.export, destination: '/second' });
  controller.rememberExport({ ...initial.export, destination: '/second' });
  controller.rememberExport({ ...initial.export, destination: '/failure' });
  await controller.settled();
  assert.deepEqual(calls, ['/first', '/second', '/failure']);
  assert.equal(controller.getSnapshot().export.destination, '/second');
  assert.match(errors[0], /Could not save export preferences/);
});
