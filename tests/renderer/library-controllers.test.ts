import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DesktopApi } from '../../src/contracts/desktop-api';
import { defaultSettings } from '../../src/contracts/settings/default-settings';
import { LibraryController } from '../../src/renderer/library/LibraryController';
import { RomProviderController } from '../../src/renderer/library/RomProviderController';
import type { MetadataCandidate } from '../../src/contracts/plugins/metadata';
import type { RomMetadataDetails } from '../../src/contracts/metadata/rom-metadata';

test('library controller initializes browsing from preferences and owns selection', () => {
  const settings = defaultSettings();
  settings.library.search = 'Mario';
  settings.library.systemId = 'nes';
  const controller = new LibraryController({} as DesktopApi, { settings, warning: null });
  assert.equal(controller.getSnapshot().query.search, 'Mario');
  assert.equal(controller.getSnapshot().query.systemId, 'nes');
  controller.actions().toggle('a');
  assert.deepEqual(controller.getSnapshot().selected, ['a']);
  controller.actions().toggle('a');
  assert.deepEqual(controller.getSnapshot().selected, []);
});

test('provider controller ignores results from an invalidated search', async () => {
  let resolve!: (results: MetadataCandidate[]) => void;
  const api = {
    searchMetadata: () =>
      new Promise<MetadataCandidate[]>((done) => {
        resolve = done;
      })
  } as unknown as DesktopApi;
  const controller = new RomProviderController(api, 'Mario');
  controller.changeProvider('example');
  const pending = controller.search({ systemId: 'nes' } as RomMetadataDetails);
  controller.changeQuery('Other');
  resolve([{ id: '1', title: 'Mario', released: '', slug: null }]);
  await pending;
  assert.deepEqual(controller.getSnapshot().results, []);
  assert.equal(controller.getSnapshot().searching, false);
});

test('paging uses applied filters without discarding pending edits', async () => {
  const requests: { search: string; offset: number }[] = [];
  const settings = defaultSettings();
  const writes: unknown[] = [];
  const api = {
    saveSettings: async (patch: Partial<typeof settings>) => {
      writes.push(patch);
      return { ...settings, ...patch };
    },
    queryLibrary: async (query: { search: string; offset: number }) => {
      requests.push(query);
      return { items: [], total: 120 };
    },
    getSystemConfiguration: async () => ({ catalogue: { systems: [] } }),
    listGameGroups: async () => [],
    listDatCatalogues: async () => [],
    getLibraryStatistics: async () => ({ systems: [] }),
    getReferenceCatalogues: async () => ({})
  } as unknown as DesktopApi;
  const controller = new LibraryController(api, { settings: defaultSettings(), warning: null });
  await controller.load();
  controller.changeFilters({ search: 'Mario' });
  await controller.actions().next();
  assert.equal(requests[1].search, requests[0].search);
  assert.equal(requests[1].offset, 50);
  assert.equal(controller.getSnapshot().query.search, 'Mario');
  assert.deepEqual(writes, []);
  await controller.actions().search();
  await controller.preferences.settled();
  assert.deepEqual(writes, [{ library: { ...settings.library, search: 'Mario' } }]);
  assert.equal(controller.preferences.getSnapshot().library.search, 'Mario');
  assert.equal(requests[2].search, 'Mario');
  assert.equal(requests[2].offset, 0);
  assert.equal(controller.actions().canPrevious, false);
});

test('restarting library initialization waits for cancellation and ignores the old page', async () => {
  let finish!: (page: { items: []; total: number }) => void;
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  let queries = 0;
  let cancellations = 0;
  const api = {
    queryLibrary: async () => {
      queries++;
      if (queries === 1) {
        return new Promise<{ items: []; total: number }>((resolve) => {
          finish = resolve;
          started();
        });
      }
      return { items: [], total: 2 };
    },
    cancelLibraryQuery: async () => {
      cancellations++;
      return true;
    },
    getSystemConfiguration: async () => ({ catalogue: { systems: [] } }),
    listGameGroups: async () => [],
    listDatCatalogues: async () => [],
    getLibraryStatistics: async () => ({ systems: [] }),
    getReferenceCatalogues: async () => ({})
  } as unknown as DesktopApi;
  const controller = new LibraryController(api, { settings: defaultSettings(), warning: null });
  const lifetime = new AbortController();
  const first = controller.load(lifetime.signal);
  await ready;
  lifetime.abort();
  controller.cancelLoad();
  const second = controller.load();
  assert.equal(queries, 1);
  finish({ items: [], total: 99 });
  await first;
  assert.notEqual(controller.getSnapshot().total, 99);
  await second;
  assert.equal(cancellations, 1);
  assert.equal(queries, 2);
  assert.equal(controller.getSnapshot().total, 2);
  assert.equal(controller.getSnapshot().busy, false);
});

test('provider discovery selects available saved preferences without starting a search', async () => {
  const api = {
    listMetadataProviders: async () => [{ id: 'metadata', name: 'Metadata' }],
    listArtworkProviders: async () => [{ id: 'art', name: 'Art', artworkTypes: ['boxart'] }]
  } as unknown as DesktopApi;
  const controller = new RomProviderController(api, 'Mario', { startWith: 'metadata', artwork: 'art' });
  await controller.load();
  assert.equal(controller.getSnapshot().provider, 'metadata');
  assert.equal(controller.getSnapshot().artworkProvider, 'art');
  assert.equal(controller.getSnapshot().searching, false);
  const unavailable = new RomProviderController(api, 'Mario', {
    startWith: 'missing',
    artwork: 'saved-only'
  });
  await unavailable.load();
  assert.equal(unavailable.getSnapshot().provider, '');
  assert.equal(unavailable.getSnapshot().artworkProvider, '');
});

test('validation and launch-path edits refresh release details and the library, including no-match results', async () => {
  const detail = { romId: 'rom', systemId: 'nes', title: 'Game' } as RomMetadataDetails;
  let validations: Awaited<ReturnType<DesktopApi['getRomValidations']>> = [];
  let entries: Awaited<ReturnType<DesktopApi['getRomEntryPoints']>> = [
    { id: 1, romId: 'rom', relativePath: 'game.nes', label: null }
  ];
  let refreshes = 0;
  let validationCalls = 0;
  const api = {
    getRomMetadata: async () => detail,
    getRomEntryPoints: async () => entries,
    getRomDisks: async () => [],
    getRomIdentification: async () => null,
    getRomValidations: async () => validations,
    listRomArtworks: async () => [],
    validateCartridge: async (romId: string, datId: number) => {
      validationCalls++;
      validations = [{ id: 1, romId, datId, datGameId: null }];
      return validations;
    },
    updateRomLaunchPaths: async (_id: string, paths: Omit<(typeof entries)[number], 'id' | 'romId'>[]) => {
      entries = paths.map((entry, index) => ({ ...entry, id: index + 1, romId: 'rom' }));
      validations = [];
    },
    queryLibrary: async () => {
      refreshes++;
      return { items: [], total: 0 };
    },
    getSystemConfiguration: async () => ({ catalogue: { systems: [] } }),
    listGameGroups: async () => [],
    listDatCatalogues: async () => [],
    getReferenceCatalogues: async () => ({}),
    getLibraryStatistics: async () => ({ systems: [] })
  } as unknown as DesktopApi;
  const controller = new LibraryController(api, { settings: defaultSettings(), warning: null });
  await controller.romDetail.open('rom');
  assert.equal(await controller.actions().validateCartridge('rom', 2), true);
  assert.deepEqual(controller.romDetail.getSnapshot().validations, [
    { id: 1, romId: 'rom', datId: 2, datGameId: null }
  ]);
  assert.equal(
    await controller.actions().saveLaunchPaths('rom', [{ relativePath: 'other.nes', label: null }], []),
    true
  );
  assert.equal(controller.romDetail.getSnapshot().entryPoints[0].relativePath, 'other.nes');
  assert.deepEqual(controller.romDetail.getSnapshot().validations, []);
  assert.equal(refreshes, 2);
  assert.equal(await controller.actions().validateCartridge('stale', 2), undefined);
  assert.equal(validationCalls, 1);
  assert.match(controller.getSnapshot().error, /selection changed/);
});
