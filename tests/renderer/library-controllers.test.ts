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

test('provider discovery lists capabilities without starting a search', async () => {
  const api = {
    listMetadataProviders: async () => [{ id: 'metadata', name: 'Metadata' }],
    listArtworkProviders: async () => [{ id: 'art', name: 'Art', artworkTypes: ['boxart'] }]
  } as unknown as DesktopApi;
  const controller = new RomProviderController(api, 'Mario');
  await controller.load();
  assert.equal(controller.getSnapshot().providers[0]?.id, 'metadata');
  assert.equal(controller.getSnapshot().artworkProviders[0]?.id, 'art');
  assert.equal(controller.getSnapshot().searching, false);
});

test('validation and launch-path edits refresh release details and the library, including no-match results', async () => {
  const detail = { romId: 'rom', systemId: 'nes', title: 'Game' } as RomMetadataDetails;
  let validations: Awaited<ReturnType<DesktopApi['getRomValidationSummary']>>['records'] = [];
  let entries: Awaited<ReturnType<DesktopApi['getRomEntryPoints']>> = [
    { id: 1, romId: 'rom', relativePath: 'game.nes', label: null }
  ];
  let refreshes = 0;
  let validationCalls = 0;
  const api = {
    getRomMetadata: async () => detail,
    getRomEntryPoints: async () => entries,
    getRomDisks: async () => [],
    getRomValidationSummary: async () => ({
      status: validations.length ? 'no-match' : 'not-validated',
      eligible: true,
      records: validations
    }),
    listRomArtworks: async () => [],
    validateCartridge: async (romId: string, datId: number) => {
      validationCalls++;
      validations = [{ id: 1, romId, datId, datGameId: null, datGameName: null }];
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
  assert.equal(controller.getSnapshot().coverageRevision, 0);
  assert.equal(await controller.actions().validateCartridge('rom', 2), true);
  assert.equal(controller.getSnapshot().coverageRevision, 1);
  assert.deepEqual(controller.romDetail.getSnapshot().validation?.records, [
    { id: 1, romId: 'rom', datId: 2, datGameId: null, datGameName: null }
  ]);
  assert.equal(
    await controller.actions().saveLaunchPaths('rom', [{ relativePath: 'other.nes', label: null }], []),
    true
  );
  assert.equal(controller.romDetail.getSnapshot().entryPoints[0].relativePath, 'other.nes');
  assert.deepEqual(controller.romDetail.getSnapshot().validation?.records, []);
  assert.equal(refreshes, 2);
  assert.equal(controller.getSnapshot().coverageRevision, 2);
  assert.equal(await controller.actions().validateCartridge('stale', 2), undefined);
  assert.equal(validationCalls, 1);
  assert.match(controller.getSnapshot().error, /selection changed/);
});

test('DAT matching is explicit, uses the selected catalogue and refreshes the library', async () => {
  const calls: number[] = [];
  let refreshes = 0;
  const api = {
    validateDatCatalogue: async (id: number) => {
      calls.push(id);
      return {
        verified: 2,
        ambiguous: 1,
        noMatch: 3,
        skipped: 4,
        errors: 1,
        firstError: 'Unavailable file',
        cancelled: false
      };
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
  await controller.load();
  assert.deepEqual(calls, []);
  assert.equal(await controller.actions().matchDat(7), true);
  assert.deepEqual(calls, [7]);
  assert.equal(refreshes, 2);
  assert.match(controller.getSnapshot().notice, /2 verified; 1 ambiguous; 3 no match; 4 skipped; 1 errors/);
  assert.equal(controller.getSnapshot().error, 'Unavailable file');
  assert.equal(controller.getSnapshot().busy, false);
});

test('DAT matching tracks only its own progress and stays busy through cancellation and refresh', async () => {
  type Result = Awaited<ReturnType<DesktopApi['validateDatCatalogue']>>;
  type Listener = Parameters<DesktopApi['onDatMatchingProgress']>[0];
  let listener!: Listener;
  let jobId = '';
  let finish!: (result: Result) => void;
  let refresh!: () => void;
  let cancels = 0;
  const api = {
    onLibraryQueryProgress: () => () => undefined,
    onRomScanProgress: () => () => undefined,
    onRomEnrichmentProgress: () => () => undefined,
    onDatMatchingProgress: (callback: Listener) => {
      listener = callback;
      return () => undefined;
    },
    validateDatCatalogue: (_id: number, job: string) => {
      jobId = job;
      return new Promise<Result>((resolve) => {
        finish = resolve;
      });
    },
    cancelDatMatching: async (job: string) => {
      assert.equal(job, jobId);
      cancels++;
      return true;
    },
    queryLibrary: () =>
      new Promise((resolve) => {
        refresh = () => resolve({ items: [], total: 0 });
      }),
    getSystemConfiguration: async () => ({ catalogue: { systems: [] } }),
    listGameGroups: async () => [],
    listDatCatalogues: async () => [],
    getReferenceCatalogues: async () => ({}),
    getLibraryStatistics: async () => ({ systems: [] })
  } as unknown as DesktopApi;
  const controller = new LibraryController(api, { settings: defaultSettings(), warning: null });
  const unsubscribe = controller.subscribeProgress();
  const pending = controller.actions().matchDat(7);
  assert.equal(controller.getSnapshot().busy, true);
  assert.equal(controller.getSnapshot().matching?.phase, 'matching');
  const progress = { total: 8, verified: 1, ambiguous: 0, noMatch: 0, skipped: 0, errors: 0 };
  listener({ jobId: 'unrelated', progress });
  assert.equal(controller.getSnapshot().matching?.progress, null);
  listener({ jobId, progress });
  assert.deepEqual(controller.getSnapshot().matching?.progress, progress);
  controller.actions().cancelMatching();
  controller.actions().cancelMatching();
  assert.equal(cancels, 1);
  assert.equal(controller.getSnapshot().matching?.phase, 'cancelling');
  finish({ verified: 1, ambiguous: 0, noMatch: 0, skipped: 0, errors: 0, firstError: null, cancelled: true });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(controller.getSnapshot().matching?.phase, 'refreshing');
  assert.equal(controller.getSnapshot().busy, true);
  assert.equal(controller.getSnapshot().coverageRevision, 0);
  refresh();
  assert.equal(await pending, true);
  assert.equal(controller.getSnapshot().matching, null);
  assert.equal(controller.getSnapshot().busy, false);
  assert.match(controller.getSnapshot().notice, /Cancelled: 1 verified/);
  assert.equal(controller.getSnapshot().coverageRevision, 1);
  unsubscribe();
});

test('selecting releases and ordinary browsing preserve assigned catalogue coverage dependencies', async () => {
  const settings = defaultSettings();
  const detail = { romId: 'rom', systemId: 'nes', title: 'Game' } as RomMetadataDetails;
  const catalogue = { id: 7, name: 'Catalogue', systemId: 'nes', games: 4, entries: 4 };
  let validationCalls = 0;
  const api = {
    queryLibrary: async () => ({ items: [], total: 0 }),
    getSystemConfiguration: async () => ({ catalogue: { systems: [] } }),
    listGameGroups: async () => [],
    listDatCatalogues: async () => [{ ...catalogue }],
    getLibraryStatistics: async () => ({ systems: [] }),
    getReferenceCatalogues: async () => ({}),
    saveSettings: async () => settings,
    getRomMetadata: async () => detail,
    getRomEntryPoints: async () => [],
    getRomDisks: async () => [],
    getRomValidationSummary: async () => ({ status: 'not-validated', eligible: false, records: [] }),
    listRomArtworks: async () => [],
    updateRomMetadata: async () => undefined,
    validateCartridge: async () => {
      validationCalls++;
      return [];
    }
  } as unknown as DesktopApi;
  const controller = new LibraryController(api, { settings, warning: null });
  await controller.load();
  const dats = controller.getSnapshot().dats;
  const revision = controller.getSnapshot().coverageRevision;
  const opened = new Promise<void>((resolve) => {
    const unsubscribe = controller.subscribe(() => {
      if (!controller.getSnapshot().busy) {
        unsubscribe();
        resolve();
      }
    });
  });
  controller.actions().open('rom');
  await opened;
  assert.equal(controller.romDetail.getSnapshot().detail?.romId, 'rom');
  await controller.actions().search();
  await controller.actions().saveMetadata({ title: 'Edited' });
  assert.equal(controller.getSnapshot().dats, dats);
  assert.equal(controller.getSnapshot().coverageRevision, revision);
  assert.equal(validationCalls, 0);
  await controller.actions().validateCartridge('rom', catalogue.id);
  assert.equal(controller.getSnapshot().dats, dats);
  assert.equal(controller.getSnapshot().coverageRevision, revision + 1);
  assert.equal(validationCalls, 1);
});

test('renaming a catalogue refreshes only the catalogue list without matching or browsing', async () => {
  const dat = { id: 1, name: 'Original', systemId: 'nes', games: 1, entries: 1 };
  const calls: string[] = [];
  const api = {
    renameDatCatalogue: async (id: number, name: string) => {
      calls.push('rename');
      assert.equal(id, dat.id);
      dat.name = name;
      return true;
    },
    listDatCatalogues: async () => {
      calls.push('list');
      return [dat];
    }
  } as unknown as DesktopApi;
  const controller = new LibraryController(api, { settings: defaultSettings(), warning: null });
  const revision = controller.getSnapshot().coverageRevision;
  assert.equal(await controller.actions().renameDat(dat.id, 'Renamed'), true);
  assert.deepEqual(calls, ['rename', 'list']);
  assert.equal(controller.getSnapshot().dats[0].name, 'Renamed');
  assert.equal(controller.getSnapshot().coverageRevision, revision);
});
