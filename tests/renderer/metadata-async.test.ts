import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CoverChoice, GameMetadata, LibraryEntry, MetadataCandidate } from '../../src/shared';
import { MetadataController } from '../../src/renderer/features/metadata/MetadataController';
import { initialMetadata } from '../../src/renderer/features/metadata/metadata-model';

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
      runPluginAction: unexpected,
      cancelPluginAction: unexpected,
      searchCovers: unexpected,
      metadataSave: unexpected,
      onPluginActionProgress: () => () => {},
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

test('plugin action progress and cancellation are scoped to the current job', async () => {
  const pending = deferred<{ message: string } | null>();
  let listener!: Parameters<MetadataApi['onPluginActionProgress']>[0];
  let job = '';
  let cancelled = '';
  let calls = 0;
  const controller = fixture({
    runPluginAction: (pluginId, actionId, jobId) => {
      calls++;
      assert.equal(pluginId, 'first');
      assert.equal(actionId, 'refresh');
      job = jobId;
      return pending.promise;
    },
    cancelPluginAction: async (jobId) => {
      cancelled = jobId;
      throw new Error('Cancel failed');
    },
    onPluginActionProgress: (callback) => {
      listener = callback;
      return () => {};
    }
  });
  const disconnect = controller.connect();
  await controller.cancelPluginAction();
  assert.equal(cancelled, '');
  const running = controller.runPluginAction('first', 'refresh');
  assert.equal(controller.getSnapshot().actionRunning, true);
  assert.equal(controller.getSnapshot().busy, true);
  listener({ jobId: 'old', message: 'Old progress' });
  assert.equal(controller.getSnapshot().actionProgress, '');
  listener({ jobId: job, message: 'Working' });
  assert.equal(controller.getSnapshot().actionProgress, 'Working');
  await controller.runPluginAction('second', 'refresh');
  assert.equal(calls, 1);
  controller.selectMetadataProvider('second');
  assert.equal(controller.getSnapshot().metadataProviderId, 'first');
  await controller.cancelPluginAction();
  assert.equal(cancelled, job);
  assert.match(controller.getSnapshot().error, /Cancel failed/);
  pending.resolve({ message: 'Done' });
  await running;
  assert.equal(controller.getSnapshot().actionMessage, 'Done');
  assert.equal(controller.getSnapshot().actionRunning, false);
  assert.equal(controller.getSnapshot().busy, false);
  listener({ jobId: job, message: 'Late progress' });
  assert.equal(controller.getSnapshot().actionProgress, '');
  controller.selectMetadataProvider('second');
  assert.equal(controller.getSnapshot().actionMessage, '');
  disconnect();
});
