import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { GameMetadata } from '../../src/contracts/metadata';
import type { CoverChoice } from '../../src/contracts/plugins/artwork';
import type { MetadataCandidate } from '../../src/contracts/plugins/metadata';
import { MetadataController } from '../../src/renderer/features/metadata/MetadataController';
import { findCatalogueProvider, initialMetadata } from '../../src/renderer/features/metadata/metadata-model';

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
const other: LibraryEntry = { ...entry, id: 'other', filename: 'other.nes', name: 'Other game' };
const candidate = { id: 'shared-id', title: 'Old result', released: '', slug: null };
const unexpected = async (): Promise<never> => assert.fail('Unexpected API call');

type MetadataApi = ConstructorParameters<typeof MetadataController>[0];

function fixture(api: Partial<MetadataApi>) {
  return new MetadataController(
    {
      listMetadataProviders: async () => assert.fail('Unexpected provider listing'),
      listArtworkProviders: async () => assert.fail('Unexpected artwork provider listing'),
      listMetadataCatalogueProviders: async () => assert.fail('Unexpected catalogue listing'),
      getMetadataCatalogueStatus: async () => 'available',
      findArtwork: async () => assert.fail('Unexpected artwork lookup'),
      searchMetadata: unexpected,
      applyMetadataCandidate: unexpected,
      refreshMetadataCatalogue: unexpected,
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
  const european = { ...entry, folder: '/roms/USA', filename: 'Game (Europe).nes' };
  controller.resetForNewGame(european);
  await controller.artwork(european, 'second');
  assert.equal(calls[0][3], 'Europe');
  const custom = { ...entry, filename: 'Game (Custom Territory).nes' };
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
      assert.deepEqual(target, { romId: entry.id });
      return pending.promise;
    }
  });
  let refreshed = 0;
  const running = controller.apply(entry, candidate.id, () => refreshed++);
  controller.resetForNewGame(other);
  pending.resolve({ romId: entry.id, ...initialMetadata(entry), title: 'Old match' });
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
      assert.deepEqual(target, { romId: entry.id });
      return pending.promise;
    }
  });
  controller.set('title', 'Edited');
  let refreshed = 0;
  const running = controller.save(entry, () => refreshed++);
  const before = controller.getSnapshot();
  controller.set('title', 'Late edit');
  controller.setSystemOverride('snes');
  controller.setQuery('Late query');
  controller.setCoverQuery('Late cover query');
  controller.selectCover('late-cover');
  assert.equal(controller.getSnapshot(), before);
  controller.resetForNewGame(other);
  pending.resolve({ romId: entry.id, ...initialMetadata(entry), title: 'Edited' });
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
  const pending = deferred<{ count: number }>();
  let listener!: Parameters<MetadataApi['onMetadataCatalogueProgress']>[0];
  let job = '';
  let cancelled = '';
  let calls = 0;
  const controller = fixture({
    refreshMetadataCatalogue: (providerId, jobId) => {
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
  const running = controller.refreshCatalogue();
  assert.equal(controller.getSnapshot().catalogueUpdating, true);
  assert.equal(controller.getSnapshot().busy, true);
  listener({ jobId: 'old', progress: { phase: 'import', processed: 99, total: null, unit: 'records' } });
  assert.equal(controller.getSnapshot().catalogueProgress, '');
  listener({
    jobId: job,
    progress: { phase: 'download', processed: 1048576, total: 2097152, unit: 'bytes' }
  });
  assert.equal(controller.getSnapshot().catalogueProgress, 'Downloading 1.0 / 2.0 MiB');
  listener({ jobId: job, progress: { phase: 'extract', processed: 524288, total: null, unit: 'bytes' } });
  assert.equal(controller.getSnapshot().catalogueProgress, 'Extracting 0.5 MiB');
  listener({ jobId: job, progress: { phase: 'import', processed: 42, total: 50, unit: 'records' } });
  assert.equal(controller.getSnapshot().catalogueProgress, 'Importing 42 / 50 games…');
  await controller.refreshCatalogue('second');
  assert.equal(calls, 1);
  controller.selectMetadataProvider('second');
  assert.equal(controller.getSnapshot().metadataProviderId, 'first');
  await controller.cancelCatalogueUpdate();
  assert.equal(cancelled, job);
  assert.match(controller.getSnapshot().error, /Cancel failed/);
  pending.resolve({ count: 42 });
  await running;
  assert.equal(controller.getSnapshot().catalogueMessage, '42 games available.');
  assert.equal(controller.getSnapshot().catalogueUpdating, false);
  assert.equal(controller.getSnapshot().busy, false);
  listener({ jobId: job, progress: { phase: 'import', processed: 43, total: null, unit: 'records' } });
  assert.equal(controller.getSnapshot().catalogueProgress, '');
  controller.selectMetadataProvider('second');
  assert.equal(controller.getSnapshot().catalogueMessage, '');
  disconnect();
});

test('catalogue refresh dispatches to the selected metadata provider', async () => {
  const calls: string[] = [];
  const controller = fixture({
    refreshMetadataCatalogue: async (providerId, jobId) => {
      assert.match(jobId, /^catalogue_/);
      calls.push(providerId);
      return { count: providerId === 'first' ? 42 : 0 };
    }
  });
  await controller.refreshCatalogue();
  assert.equal(controller.getSnapshot().catalogueMessage, '42 games available.');
  controller.selectMetadataProvider('second');
  await controller.refreshCatalogue();
  assert.equal(controller.getSnapshot().catalogueMessage, '0 games available.');
  await controller.refreshCatalogue('');
  assert.match(controller.getSnapshot().error, /Choose a metadata provider/);
  assert.deepEqual(calls, ['first', 'second']);
  assert.equal(controller.getSnapshot().catalogueUpdating, false);
});

test('the metadata editor only offers catalogue operations for the selected provider ID', () => {
  const catalogue = { id: 'first', name: 'First' };
  assert.equal(findCatalogueProvider([], 'first'), undefined);
  assert.equal(findCatalogueProvider([catalogue], 'other'), undefined);
  assert.equal(findCatalogueProvider([catalogue], 'first'), catalogue);
});

test('catalogue status requests ignore obsolete provider selections and aborted requests', async () => {
  const first = deferred<'missing'>();
  const second = deferred<'available'>();
  const controller = fixture({
    getMetadataCatalogueStatus: (id) => (id === 'first' ? first.promise : second.promise)
  });
  const initial = controller.loadCatalogueStatus('first');
  assert.deepEqual(controller.getSnapshot().catalogueAvailability, {
    providerId: 'first',
    status: null,
    error: ''
  });
  controller.selectMetadataProvider('second');
  const current = controller.loadCatalogueStatus('second');
  second.resolve('available');
  await current;
  first.resolve('missing');
  await initial;
  assert.deepEqual(controller.getSnapshot().catalogueAvailability, {
    providerId: 'second',
    status: 'available',
    error: ''
  });

  const abort = new AbortController();
  const request = controller.loadCatalogueStatus('second', abort.signal);
  abort.abort();
  const snapshot = controller.getSnapshot();
  await request;
  assert.equal(controller.getSnapshot(), snapshot);
  await controller.loadCatalogueStatus('first', abort.signal);
  assert.equal(controller.getSnapshot(), snapshot);
  controller.selectMetadataProvider('unmanaged');
  assert.equal(controller.getSnapshot().catalogueAvailability, null);
});

test('a refresh checks the actual catalogue state after both successful and failed operations', async () => {
  let status: 'missing' | 'available' | 'invalid' = 'missing';
  let failure = false;
  const calls: string[] = [];
  const controller = fixture({
    getMetadataCatalogueStatus: async (id) => {
      calls.push(id);
      return status;
    },
    refreshMetadataCatalogue: async () => {
      if (failure) {
        throw new Error('Refresh failed');
      }
      status = 'available';
      return { count: 12 };
    },
    searchMetadata: async () => []
  });
  await controller.loadCatalogueStatus('first');
  assert.equal(controller.getSnapshot().catalogueAvailability?.status, 'missing');
  await controller.refreshCatalogue();
  assert.equal(controller.getSnapshot().catalogueAvailability?.status, 'available');
  assert.equal(controller.getSnapshot().catalogueMessage, '12 games available.');
  await controller.search(entry);
  assert.equal(controller.getSnapshot().notice, 'No metadata matched this title.');
  failure = true;
  await controller.refreshCatalogue();
  assert.equal(controller.getSnapshot().catalogueAvailability?.status, 'available');
  assert.match(controller.getSnapshot().error, /Refresh failed/);
  assert.equal(controller.getSnapshot().notice, '');
  status = 'invalid';
  await controller.refreshCatalogue();
  assert.equal(controller.getSnapshot().catalogueAvailability?.status, 'invalid');
  assert.match(controller.getSnapshot().error, /Refresh failed/);
  assert.deepEqual(calls, ['first', 'first', 'first', 'first']);
});

test('catalogue status transport errors are distinct from invalid catalogues and can be retried', async () => {
  let failure = true;
  const controller = fixture({
    getMetadataCatalogueStatus: async () => {
      if (failure) {
        throw new Error('Status unavailable');
      }
      return 'incompatible';
    }
  });
  await controller.loadCatalogueStatus('first');
  assert.equal(controller.getSnapshot().catalogueAvailability?.status, null);
  assert.match(controller.getSnapshot().catalogueAvailability?.error ?? '', /Status unavailable/);
  failure = false;
  await controller.loadCatalogueStatus('first');
  assert.deepEqual(controller.getSnapshot().catalogueAvailability, {
    providerId: 'first',
    status: 'incompatible',
    error: ''
  });
});

test('a failed search rechecks availability when the published catalogue has changed externally', async () => {
  let status: 'available' | 'missing' = 'available';
  const controller = fixture({
    getMetadataCatalogueStatus: async () => status,
    searchMetadata: async () => {
      status = 'missing';
      throw new Error('Catalogue is missing');
    }
  });
  await controller.loadCatalogueStatus('first');
  await controller.search(entry);
  assert.equal(controller.getSnapshot().catalogueAvailability?.status, 'missing');
  assert.match(controller.getSnapshot().error, /Catalogue is missing/);
  assert.equal(controller.getSnapshot().notice, '');
  assert.deepEqual(controller.getSnapshot().results, []);
});
