import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DesktopApi } from '../../src/desktop-api';
import type { EnrichmentReceipt, EnrichmentProgress } from '../../src/contracts/enrichment';
import { EnrichmentController } from '../../src/renderer/features/metadata/EnrichmentController';

type Api = ConstructorParameters<typeof EnrichmentController>[0];
const result: EnrichmentReceipt = {
  processed: 1,
  metadataAdded: 1,
  coversAdded: 0,
  unresolved: 1,
  errors: 0,
  cancelled: false
};
const progress: EnrichmentProgress = { ...result, total: 2, title: 'Game', lastError: null };

function fixture(overrides: Partial<Api> = {}) {
  let listener: Parameters<DesktopApi['onEnrichmentProgress']>[0] | undefined;
  const requests: Parameters<Api['enrichCollection']>[] = [];
  const errors: string[] = [];
  let refreshes = 0;
  const api: Api = {
    listMetadataProviders: async () => [
      { id: 'metadata', name: 'Metadata' },
      { id: 'preferred', name: 'Preferred' }
    ],
    listArtworkProviders: async () => [{ id: 'artwork', name: 'Artwork' }],
    enrichCollection: async (...args) => {
      requests.push(args);
      return result;
    },
    cancelEnrichment: async () => true,
    onEnrichmentProgress: (receive) => {
      listener = receive;
      return () => {
        listener = undefined;
      };
    },
    ...overrides
  };
  const controller = new EnrichmentController(api, () => 'job');
  const run = (systemId: string | null, startWith = 'manual') =>
    controller.run(
      systemId,
      { startWith, artwork: 'saved-only' },
      () => {
        refreshes++;
      },
      (error) => errors.push(error)
    );
  return {
    controller,
    requests,
    errors,
    run,
    refreshes: () => refreshes,
    progress: (jobId: string) => listener?.({ jobId, progress })
  };
}

test('collection controller uses the selected provider or first registered provider and refreshes the library', async () => {
  const f = fixture();
  await f.run(null);
  assert.deepEqual(f.requests[0], [
    { systemId: null, metadataProviderId: 'metadata', artworkProviderId: 'artwork' },
    'job'
  ]);
  await f.run('nes', 'preferred');
  assert.deepEqual(f.requests[1], [
    { systemId: 'nes', metadataProviderId: 'preferred', artworkProviderId: 'artwork' },
    'job'
  ]);
  assert.equal(f.controller.getSnapshot().busy, false);
  assert.match(f.controller.getSnapshot().message, /1 metadata records/);
  assert.equal(f.refreshes(), 2);
});

test('collection controller tracks only its own progress, prevents overlap and supports cancellation', async () => {
  let finish!: (value: EnrichmentReceipt) => void;
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const f = fixture({
    enrichCollection: () =>
      new Promise<EnrichmentReceipt>((resolve) => {
        finish = resolve;
        started();
      }),
    cancelEnrichment: async (id) => {
      assert.equal(id, 'job');
      finish({ ...result, cancelled: true });
      return true;
    }
  });
  const disconnect = f.controller.connect();
  const running = f.run(null);
  await ready;
  await f.run('nes');
  f.progress('other');
  assert.equal(f.controller.getSnapshot().progress, null);
  f.progress('job');
  assert.deepEqual(f.controller.getSnapshot().progress, progress);
  await f.controller.cancel((error) => assert.fail(error));
  await running;
  assert.match(f.controller.getSnapshot().message, /^Cancelled/);
  assert.equal(f.controller.getSnapshot().busy, false);
  assert.equal(f.controller.getSnapshot().progress, null);
  disconnect();
});

test('collection controller handles cancelled startup, absent providers and failed jobs', async () => {
  let discover!: (value: Awaited<ReturnType<Api['listMetadataProviders']>>) => void;
  const delayed = fixture({
    listMetadataProviders: () =>
      new Promise((resolve) => {
        discover = resolve;
      })
  });
  const running = delayed.run(null);
  await delayed.controller.cancel((error) => assert.fail(error));
  discover([{ id: 'metadata', name: 'Metadata' }]);
  await running;
  assert.equal(delayed.requests.length, 0);
  assert.equal(delayed.controller.getSnapshot().message, 'Cancelled before starting.');
  const unavailable = fixture({ listArtworkProviders: async () => [] });
  await unavailable.run(null);
  assert.match(unavailable.errors.at(-1) ?? '', /provider/);
  assert.equal(unavailable.controller.getSnapshot().busy, false);
  const failed = fixture({
    enrichCollection: async () => {
      throw new Error('Unavailable');
    }
  });
  await failed.run(null);
  assert.match(failed.errors.at(-1) ?? '', /Unavailable/);
  assert.equal(failed.refreshes(), 1);
});
