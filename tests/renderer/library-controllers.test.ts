import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DesktopApi } from '../../src/desktop-api';
import { defaultSettings } from '../../src/settings/default-settings';
import { LibraryController } from '../../src/renderer/app/library-controller';
import { RomProviderController } from '../../src/renderer/app/rom-provider-controller';
import type { MetadataCandidate } from '../../src/contracts/plugins/metadata';
import type { RomMetadataDetails } from '../../src/contracts/rom-metadata';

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
  const api = {
    queryLibrary: async (query: { search: string; offset: number }) => {
      requests.push(query);
      return { items: [], total: 120 };
    },
    getSystemConfiguration: async () => ({ catalogue: { systems: [] } }),
    listGameGroups: async () => [],
    listDatCatalogues: async () => [],
    getReferenceCatalogues: async () => ({})
  } as unknown as DesktopApi;
  const controller = new LibraryController(api, { settings: defaultSettings(), warning: null });
  await controller.load();
  controller.changeFilters({ search: 'Mario' });
  await controller.actions().next();
  assert.equal(requests[1].search, requests[0].search);
  assert.equal(requests[1].offset, 50);
  assert.equal(controller.getSnapshot().query.search, 'Mario');
  await controller.actions().search();
  assert.equal(requests[2].search, 'Mario');
  assert.equal(requests[2].offset, 0);
  assert.equal(controller.actions().canPrevious, false);
});
