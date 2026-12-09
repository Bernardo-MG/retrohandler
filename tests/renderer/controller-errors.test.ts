import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RomSourceInfo, LibraryEntry } from '../../src/shared';
import type { LibraryApi } from '../../src/desktop-api';
import { defaultSettings } from '../../src/settings/default-settings';
import { LibraryController } from '../../src/renderer/features/library/LibraryController';
import { MetadataController } from '../../src/renderer/features/metadata/MetadataController';
import { SettingsController } from '../../src/renderer/features/settings/SettingsController';

const romSource: RomSourceInfo = {
  rootPath: '/roms',
  systemId: 'nes',
  scannedAt: '',
  gameCount: 1,
  ignored: 0,
  warningCount: 0
};
const entry: LibraryEntry = {
  id: 'rom',
  source: romSource.rootPath,
  folder: romSource.rootPath,
  filename: 'game.nes',
  name: 'Game',
  systemId: 'nes',
  sourceSystemId: 'nes',
  bytes: 42
};

const reject = async (): Promise<never> => {
  throw new Error('Unavailable');
};

describe('LibraryController', () => {
  const api: LibraryApi = {
    bulkAssignSystem: reject,
    listRomSources: reject,
    listSystems: reject,
    queryLibrary: reject,
    removeRomSource: reject
  };

  it('finishes hydration and page loading even when the API fails', async () => {
    const errors: string[] = [];
    const controller = new LibraryController(api, defaultSettings().library, (message) =>
      errors.push(message)
    );
    const signal = new AbortController().signal;

    await controller.loadInitialSources(signal);
    await controller.loadPage(signal);
    await controller.loadSystems(0, signal);

    assert.equal(controller.getSnapshot().ready, true);
    assert.equal(controller.getSnapshot().loading, false);
    assert.equal(controller.getSnapshot().page.total, 0);
    assert.equal(errors.length, 3);
    assert.match(errors[0], /Could not load ROM sources/);
    assert.ok(errors.every((error) => error.includes('Unavailable')));
  });

  it('preserves the selected system and revision when directory removal fails', async () => {
    const errors: string[] = [];
    const controller = new LibraryController(api, defaultSettings().library, (message) =>
      errors.push(message)
    );
    controller.selectSystem('nes');

    await controller.remove(romSource.rootPath);

    assert.equal(controller.getSnapshot().preferences.systemId, 'nes');
    assert.equal(controller.getSnapshot().revision, 0);
    assert.equal(errors.length, 1);
  });

  it('retains a selected system without ROMs and the metadata editor', async () => {
    const initial = { ...defaultSettings().library, systemId: 'nes' };
    const controller = new LibraryController(
      { ...api, listSystems: async () => [{ systemId: 'snes', count: 1 }] },
      initial,
      assert.fail
    );
    controller.setOffset(100);
    controller.setDetails(entry);

    await controller.loadSystems(0, new AbortController().signal);

    assert.equal(controller.getSnapshot().preferences.systemId, 'nes');
    assert.equal(controller.getSnapshot().offset, 100);
    assert.equal(controller.getSnapshot().details, entry);
  });
});

describe('MetadataController', () => {
  it('reports failed searches and plugin actions, and allows a later successful search', async () => {
    let failing = true;
    const controller = new MetadataController(
      {
        listMetadataProviders: async () => assert.fail('Unexpected provider listing'),
        listArtworkProviders: async () => assert.fail('Unexpected artwork provider listing'),
        listMetadataCatalogueProviders: async () => assert.fail('Unexpected catalogue listing'),
        getMetadataCatalogueStatus: async () => 'available',
        findArtwork: async () => assert.fail('Unexpected artwork lookup'),
        searchMetadata: async () =>
          failing ? reject() : [{ id: '1', title: 'Game', released: '', slug: null }],
        applyMetadataCandidate: reject,
        refreshMetadataCatalogue: reject,
        cancelMetadataCatalogueUpdate: reject,
        searchCovers: async () => [],
        metadataSave: reject,
        onMetadataCatalogueProgress: () => () => {}
      },
      entry,
      defaultSettings().metadata
    );

    await controller.search(entry);
    assert.match(controller.getSnapshot().error, /Choose a metadata provider/);
    controller.selectMetadataProvider('launchbox');
    await controller.search(entry);
    assert.equal(controller.getSnapshot().busy, false);
    assert.match(controller.getSnapshot().error, /Unavailable/);
    failing = false;
    await controller.search(entry);
    assert.equal(controller.getSnapshot().results.length, 1);
    assert.equal(controller.getSnapshot().error, '');
    await controller.artwork(entry);
    assert.match(controller.getSnapshot().notice, /No downloadable box art/);
    await controller.refreshCatalogue();
    assert.match(controller.getSnapshot().error, /Unavailable/);
    await controller.cancelCatalogueUpdate();
  });
});

describe('SettingsController', () => {
  it('surfaces storage and reset failures without leaving the dialog busy', async () => {
    const controller = new SettingsController(
      {
        getSettings: async () => assert.fail('Unexpected settings read'),
        getStorageInfo: reject,
        chooseExportFolder: reject,
        cleanupArtworkCache: reject,
        saveSettings: reject,
        resetSettings: reject
      },
      defaultSettings()
    );

    await controller.refreshStorage();
    assert.equal(controller.getSnapshot().storageLoading, false);
    assert.equal(controller.getSnapshot().storage, null);
    assert.match(controller.getSnapshot().storageError, /Unavailable/);
    await controller.cleanup();
    assert.equal(controller.getSnapshot().busy, false);
    await controller.chooseDestination();
    assert.match(controller.getSnapshot().error, /Unavailable/);
    await controller.reset(() => assert.fail('Unexpected reset'));
    assert.equal(controller.getSnapshot().busy, false);
    assert.match(controller.getSnapshot().error, /Unavailable/);
  });
});
