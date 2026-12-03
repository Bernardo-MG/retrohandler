import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { ExportPlan } from '../../src/contracts/plugins/export';
import type { DesktopApi } from '../../src/desktop-api';
import { MetadataController } from '../../src/renderer/features/metadata/MetadataController';
import { ExportController } from '../../src/renderer/features/export/ExportController';

const entry: LibraryEntry = {
  id: 'rom',
  source: '/roms',
  relativePath: 'game.nes',
  name: 'Game',
  system: 'NES',
  extension: '.nes',
  bytes: 42
};

function metadataFixture() {
  const searches: string[] = [];
  const applications: string[] = [];
  const artwork: string[] = [];
  const api: ConstructorParameters<typeof MetadataController>[0] = {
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

test('switching exporters discards previous overrides and requires a fresh preview', async () => {
  const previews: Parameters<DesktopApi['previewExport']>[] = [];
  const runs: Parameters<DesktopApi['runExport']>[] = [];
  const controller = new ExportController(
    {
      listSystems: async () => [],
      chooseExportFolder: async () => null,
      previewExport: async (id, options): Promise<ExportPlan> => {
        previews.push([id, options]);
        return {
          destination: options.destination,
          files: [{ source: '/roms/game.nes', relativeDestination: 'game.nes', size: 42, kind: 'rom' }],
          systems: ['nes'],
          warnings: [],
          conflicts: [],
          bytes: 0,
          fingerprint: `${id}-approved`,
          skippedRoms: 0
        };
      },
      runExport: async (id, options, fingerprint) => {
        runs.push([id, options, fingerprint]);
        return { copied: 0 };
      }
    },
    entry.source,
    { destination: '/export', includeArtwork: false, overrides: { NES: 'first' }, exporterId: 'first' }
  );
  await controller.requestPreview(entry.source);
  await controller.run(entry.source, 'second');
  assert.equal(runs.length, 0);
  controller.selectExporter('second');
  assert.equal(controller.getSnapshot().plan, null);
  assert.deepEqual(controller.getSnapshot().overrides, {});
  await controller.run(entry.source);
  assert.equal(runs.length, 0);
  controller.changeMapping('NES', 'second');
  await controller.requestPreview(entry.source);
  await controller.run(entry.source);
  assert.deepEqual(
    previews.map(([id]) => id),
    ['first', 'second']
  );
  assert.deepEqual(runs, [['second', previews[1][1], 'second-approved']]);
  assert.deepEqual(previews[1][1].overrides, { NES: 'second' });
  controller.selectExporter('');
  await controller.requestPreview(entry.source);
  assert.match(controller.getSnapshot().error, /Choose an exporter/);
  assert.equal(previews.length, 2);
});
