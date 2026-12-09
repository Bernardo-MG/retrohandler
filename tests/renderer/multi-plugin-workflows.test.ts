import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { DesktopApi } from '../../src/desktop-api';
import { MetadataController } from '../../src/renderer/features/metadata/MetadataController';
import { ExportController } from '../../src/renderer/features/export/ExportController';

const entry: LibraryEntry = {
  id: 'rom',
  source: '/roms',
  folder: '/roms',
  filename: 'game.nes',
  name: 'Game',
  systemId: 'nes',
  sourceSystemId: 'nes',
  bytes: 42
};

function metadataFixture() {
  const searches: string[] = [];
  const applications: string[] = [];
  const artwork: string[] = [];
  const api: ConstructorParameters<typeof MetadataController>[0] = {
    listMetadataProviders: async () => assert.fail('Unexpected provider listing'),
    listArtworkProviders: async () => assert.fail('Unexpected artwork provider listing'),
    listMetadataCatalogueProviders: async () => assert.fail('Unexpected catalogue listing'),
    findArtwork: async () => assert.fail('Unexpected artwork lookup'),
    searchMetadata: async (id) => {
      searches.push(id);
      return [{ id: 'shared-id', title: id, released: '', slug: null }];
    },
    applyMetadataCandidate: async (provider, target, providerId) => {
      applications.push(provider);
      return {
        ...target,
        title: provider,
        description: '',
        released: '',
        developer: '',
        publisher: '',
        genre: '',
        provider,
        providerId,
        providerSlug: null,
        artworkId: null
      };
    },
    searchCovers: async (id) => {
      artwork.push(id);
      return [{ title: id, artworkId: `${id}-cover` }];
    },
    metadataSave: async (target, form) => ({ ...target, ...form, artworkId: form.artworkId ?? null }),
    downloadMetadataCatalogue: async () => assert.fail('Unexpected catalogue download'),
    importMetadataCatalogue: async () => assert.fail('Unexpected catalogue import'),
    cancelMetadataCatalogueUpdate: async () => false,
    onMetadataCatalogueProgress: () => () => {}
  };
  const controller = new MetadataController(api, entry, { startWith: 'manual', artwork: 'saved-only' });
  return { controller, searches, applications, artwork };
}

test('switching metadata and artwork providers clears results without mixing provider identities', async () => {
  const { controller, searches, applications, artwork } = metadataFixture();
  controller.selectMetadataProvider('first');
  await controller.search(entry);
  assert.equal(controller.getSnapshot().results[0].title, 'first');
  controller.selectMetadataProvider('second');
  assert.deepEqual(controller.getSnapshot().results, []);
  await controller.search(entry);
  assert.equal(controller.getSnapshot().results[0].title, 'second');
  let saved = 0;
  await controller.apply(entry, 'shared-id', () => saved++);
  assert.equal(saved, 1);
  assert.equal(controller.getSnapshot().form.provider, 'second');
  assert.deepEqual(searches, ['first', 'second']);
  assert.deepEqual(applications, ['second']);

  controller.selectArtworkProvider('art-first');
  await controller.artwork(entry);
  assert.equal(controller.getSnapshot().covers[0].title, 'art-first');
  controller.selectArtworkProvider('art-second');
  assert.deepEqual(controller.getSnapshot().covers, []);
  await controller.artwork(entry);
  controller.selectCover('art-second-cover');
  assert.equal(controller.getSnapshot().form.artworkId, 'art-second-cover');
  assert.deepEqual(artwork, ['art-first', 'art-second']);
  assert.equal(controller.getSnapshot().form.provider, 'second');
});

test('missing provider selections do not invoke capability APIs or prevent manual edits', async () => {
  const { controller, searches, applications, artwork } = metadataFixture();
  await controller.search(entry);
  assert.match(controller.getSnapshot().error, /Choose a metadata provider/);
  await controller.apply(entry, 'shared-id', () => assert.fail('Unexpected application'));
  assert.match(controller.getSnapshot().error, /Choose a metadata provider/);
  await controller.artwork(entry);
  assert.match(controller.getSnapshot().error, /Choose an artwork provider/);
  assert.deepEqual([searches, applications, artwork], [[], [], []]);
  controller.set('title', 'Manual edit');
  let saved = false;
  await controller.save(entry, () => {
    saved = true;
  });
  assert.equal(saved, true);
  assert.equal(controller.getSnapshot().form.title, 'Manual edit');
  assert.equal(controller.getSnapshot().error, '');
});

test('switching exporters uses independent export mappings', async () => {
  const runs: Parameters<DesktopApi['prepareExport']>[] = [];
  const controller = new ExportController(
    {
      listSystems: async () => [],
      listExporters: async () => assert.fail('Unexpected exporter listing'),
      chooseExportFolder: async () => null,
      prepareExport: async (id, options) => {
        runs.push([id, options]);
        return { preparationId: id, exportableRoms: 1, skippedRoms: 0, warnings: [], collisions: [] };
      },
      runExport: async () => ({ copied: 0 }),
      discardExport: async () => {}
    },
    entry.systemId,
    { destination: '/export', includeArtwork: false, overrides: { nes: 'first' }, exporterId: 'first' }
  );
  await controller.run(entry.systemId, 'second');
  assert.equal(runs.length, 0);
  await controller.run(entry.systemId);
  controller.selectExporter('second');
  assert.equal(controller.getSnapshot().completed, null);
  assert.deepEqual(controller.getSnapshot().overrides, {});
  controller.changeMapping('nes', 'second');
  await controller.run(entry.systemId);
  assert.deepEqual(
    runs.map(([id]) => id),
    ['first', 'second']
  );
  assert.deepEqual(runs[0][1].overrides, { nes: 'first' });
  assert.deepEqual(runs[1][1].overrides, { nes: 'second' });
  controller.selectExporter('');
  await controller.run(entry.systemId);
  assert.match(controller.getSnapshot().error, /Choose an exporter/);
  assert.equal(runs.length, 2);
});
