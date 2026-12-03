import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { GameMetadata } from '../../src/contracts/metadata';
import type { CoverChoice } from '../../src/contracts/plugins/artwork';
import type { MetadataCandidate } from '../../src/contracts/plugins/metadata';
import { MetadataController } from '../../src/renderer/features/metadata/MetadataController';
import {
  availableCatalogueOperations,
  initialMetadata
} from '../../src/renderer/features/metadata/metadata-model';

const entry: LibraryEntry = {
  id: 'rom',
  source: '/roms',
  relativePath: 'game.nes',
  name: 'Game',
  system: 'NES',
  extension: '.nes',
  bytes: 42
};
const other: LibraryEntry = { ...entry, id: 'other', relativePath: 'other.nes', name: 'Other game' };
const candidate = { id: 'shared-id', title: 'Old result', released: '', slug: null };
const unexpected = async (): Promise<never> => assert.fail('Unexpected API call');

type MetadataApi = ConstructorParameters<typeof MetadataController>[0];

function fixture(api: Partial<MetadataApi>) {
  return new MetadataController(
    {
      searchMetadata: unexpected,
      applyMetadataCandidate: unexpected,
      downloadMetadataCatalogue: unexpected,
      importMetadataCatalogue: unexpected,
      cancelMetadataCatalogueUpdate: unexpected,
      searchCovers: unexpected,
      metadataSave: unexpected,
      onMetadataCatalogueProgress: () => () => {},
      ...api
    },
    entry,
    { startWith: 'first', artwork: 'second' }
  );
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

test('metadata search results are discarded after switching games, even when switching back', async () => {
  const pending = deferred<MetadataCandidate[]>();
  const controller = fixture({ searchMetadata: () => pending.promise });
  const running = controller.search(entry);
  controller.resetForNewGame(other);
  controller.resetForNewGame(entry);
  pending.resolve([candidate]);
  await running;
  assert.deepEqual(controller.getSnapshot().results, []);
  assert.equal(controller.getSnapshot().busy, false);
});

test('same-game row refresh does not invalidate an active search', async () => {
  const pending = deferred<MetadataCandidate[]>();
  const controller = fixture({ searchMetadata: () => pending.promise });
  const running = controller.search(entry);
  controller.resetForNewGame({ ...entry, name: 'Refreshed' });
  pending.resolve([candidate]);
  await running;
  assert.deepEqual(controller.getSnapshot().results, [candidate]);
});

test('artwork search sends the region label rather than a ROM path', async () => {
  const calls: Parameters<MetadataApi['searchCovers']>[] = [];
  const controller = fixture({
    searchCovers: async (...args) => {
      calls.push(args);
      return [];
    }
  });
  const european = { ...entry, relativePath: 'USA/Game (Europe).nes' };
  controller.resetForNewGame(european);
  await controller.artwork(european, 'second');
  assert.equal(calls[0][3], 'Europe');
  const custom = { ...entry, relativePath: 'Game (Custom Territory).nes' };
  controller.resetForNewGame(custom);
  await controller.artwork(custom, 'second');
  assert.equal(calls[1][3], 'Custom Territory');
  controller.resetForNewGame(entry);
  await controller.artwork(entry, 'second');
  assert.equal(calls[2][3], undefined);
});

test('stale artwork results and errors do not appear in the new game editor', async () => {
  const pending = deferred<CoverChoice[]>();
  const failure = deferred<CoverChoice[]>();
  let calls = 0;
  const controller = fixture({ searchCovers: () => (++calls === 1 ? pending.promise : failure.promise) });
  const first = controller.artwork(entry);
  controller.resetForNewGame(other);
  pending.resolve([{ title: 'Old cover', artworkId: 'old-cover' }]);
  await first;
  assert.deepEqual(controller.getSnapshot().covers, []);
  assert.equal(controller.getSnapshot().notice, '');
  const second = controller.artwork(other);
  controller.resetForNewGame(entry);
  failure.reject(new Error('Old failure'));
  await second;
  assert.equal(controller.getSnapshot().error, '');
  assert.equal(controller.getSnapshot().busy, false);
});

test('a completed metadata write refreshes the library without replacing a different game draft', async () => {
  const pending = deferred<GameMetadata>();
  const controller = fixture({
    applyMetadataCandidate: async (_provider, target) => {
      assert.deepEqual(target, { source: entry.source, relativePath: entry.relativePath });
      return pending.promise;
    }
  });
  let refreshed = 0;
  const running = controller.apply(entry, candidate.id, () => refreshed++);
  controller.resetForNewGame(other);
  pending.resolve({ ...entry, ...initialMetadata(entry), title: 'Old match' });
  await running;
  assert.equal(refreshed, 1);
  assert.equal(controller.getSnapshot().form.title, other.name);
  assert.equal(controller.getSnapshot().notice, '');
  assert.equal(controller.getSnapshot().busy, false);
});

test('busy edits cannot change the pending save, and stale entry actions do not call the API', async () => {
  const pending = deferred<GameMetadata>();
  let calls = 0;
  const controller = fixture({
    metadataSave: async (target, form) => {
      calls++;
      assert.equal(form.title, 'Edited');
      assert.equal(form.artworkId, null);
      assert.equal(form.systemOverride, null);
      assert.deepEqual(target, { source: entry.source, relativePath: entry.relativePath });
      return pending.promise;
    }
  });
  controller.set('title', 'Edited');
  let refreshed = 0;
  const running = controller.save(entry, () => refreshed++);
  const before = controller.getSnapshot();
  controller.set('title', 'Late edit');
  controller.setSystemOverride('SNES');
  controller.setQuery('Late query');
  controller.setCoverQuery('Late cover query');
  controller.selectCover('late-cover');
  assert.equal(controller.getSnapshot(), before);
  controller.resetForNewGame(other);
  pending.resolve({ ...entry, ...initialMetadata(entry), title: 'Edited' });
  await running;
  assert.equal(refreshed, 1);
  assert.equal(controller.getSnapshot().form.title, other.name);
  assert.equal(controller.getSnapshot().notice, '');
  await controller.save(entry, () => assert.fail('Unexpected refresh'));
  await controller.search(entry);
  await controller.artwork(entry);
  await controller.apply(entry, candidate.id, () => assert.fail('Unexpected refresh'));
  assert.equal(calls, 1);
  assert.equal(controller.getSnapshot().error, '');
  controller.set('title', 'New edit');
  assert.equal(controller.getSnapshot().form.title, 'New edit');
});

test('catalogue progress and cancellation are scoped to the current job', async () => {
  const pending = deferred<{ message: string }>();
  let listener!: Parameters<MetadataApi['onMetadataCatalogueProgress']>[0];
  let job = '';
  let cancelled = '';
  let calls = 0;
  const controller = fixture({
    downloadMetadataCatalogue: (providerId, jobId) => {
      calls++;
      assert.equal(providerId, 'first');
      job = jobId;
      return pending.promise;
    },
    cancelMetadataCatalogueUpdate: async (jobId) => {
      cancelled = jobId;
      throw new Error('Cancel failed');
    },
    onMetadataCatalogueProgress: (callback) => {
      listener = callback;
      return () => {};
    }
  });
  const disconnect = controller.connect();
  await controller.cancelCatalogueUpdate();
  assert.equal(cancelled, '');
  const running = controller.downloadCatalogue();
  assert.equal(controller.getSnapshot().catalogueUpdating, true);
  assert.equal(controller.getSnapshot().busy, true);
  listener({ jobId: 'old', message: 'Old progress' });
  assert.equal(controller.getSnapshot().catalogueProgress, '');
  listener({ jobId: job, message: 'Working' });
  assert.equal(controller.getSnapshot().catalogueProgress, 'Working');
  await controller.importCatalogue('second');
  assert.equal(calls, 1);
  controller.selectMetadataProvider('second');
  assert.equal(controller.getSnapshot().metadataProviderId, 'first');
  await controller.cancelCatalogueUpdate();
  assert.equal(cancelled, job);
  assert.match(controller.getSnapshot().error, /Cancel failed/);
  pending.resolve({ message: 'Done' });
  await running;
  assert.equal(controller.getSnapshot().catalogueMessage, 'Done');
  assert.equal(controller.getSnapshot().catalogueUpdating, false);
  assert.equal(controller.getSnapshot().busy, false);
  listener({ jobId: job, message: 'Late progress' });
  assert.equal(controller.getSnapshot().catalogueProgress, '');
  controller.selectMetadataProvider('second');
  assert.equal(controller.getSnapshot().catalogueMessage, '');
  disconnect();
});

test('catalogue operations dispatch explicit commands for the selected metadata provider', async () => {
  const calls: [string, string][] = [];
  const controller = fixture({
    downloadMetadataCatalogue: async (providerId, jobId) => {
      assert.match(jobId, /^catalogue_/);
      calls.push([providerId, 'download']);
      return { message: 'download complete' };
    },
    importMetadataCatalogue: async (providerId, jobId) => {
      assert.match(jobId, /^catalogue_/);
      calls.push([providerId, 'import']);
      return { message: 'import complete' };
    }
  });
  await controller.downloadCatalogue();
  assert.equal(controller.getSnapshot().catalogueMessage, 'download complete');
  controller.selectMetadataProvider('second');
  await controller.importCatalogue();
  assert.equal(controller.getSnapshot().catalogueMessage, 'import complete');
  await controller.downloadCatalogue('');
  assert.match(controller.getSnapshot().error, /Choose a metadata provider/);
  assert.deepEqual(calls, [
    ['first', 'download'],
    ['second', 'import']
  ]);
  assert.equal(controller.getSnapshot().catalogueUpdating, false);
});

test('a dismissed import picker does not report a completed catalogue update', async () => {
  const controller = fixture({ importMetadataCatalogue: async () => null });
  await controller.importCatalogue();
  assert.equal(controller.getSnapshot().catalogueMessage, '');
  assert.equal(controller.getSnapshot().catalogueUpdating, false);
  assert.equal(controller.getSnapshot().busy, false);
});

test('the metadata editor only offers catalogue operations for the selected provider ID', () => {
  const download = { label: 'Update game index', description: 'Fetch records' };
  const importFile = { label: 'Read local data', description: 'Choose a file' };
  const catalogue = { id: 'first', name: 'First', download, import: importFile };
  const unavailable = { download: undefined, import: undefined };
  assert.deepEqual(availableCatalogueOperations([], 'first'), unavailable);
  assert.deepEqual(availableCatalogueOperations([catalogue], 'other'), unavailable);
  assert.deepEqual(availableCatalogueOperations([catalogue], 'first'), { download, import: importFile });
});
