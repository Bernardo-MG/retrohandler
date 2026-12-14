import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../src/ipc-channels';
import type { MetadataCatalogueStatus } from '../../src/contracts/plugins/metadata-catalogue';
import type { EnrichmentReceipt } from '../../src/contracts/enrichment';
import type {
  ArtworkProvider,
  MetadataProvider,
  MetadataCatalogueManager
} from '../../src/main/plugins/capabilities';
import { Registry } from '../../src/main/components/registry';
import { CollectionEnrichment, LibraryOperations } from '../../src/main/services/library';
import { registerEnrichmentIpc } from '../../src/main/ipc/enrichment-ipc';
import type { LibraryEntry } from '../../src/shared';

class Sender extends EventEmitter {
  readonly messages: unknown[][] = [];

  constructor(readonly id: number) {
    super();
  }

  isDestroyed(): boolean {
    return false;
  }

  send(...args: unknown[]): void {
    this.messages.push(args);
  }
}

const request = { systemId: 'nes', metadataProviderId: 'metadata', artworkProviderId: 'artwork' };
const entry: LibraryEntry = {
  id: 'rom',
  name: 'Game',
  systemId: 'nes',
  sourceSystemId: 'nes',
  source: '/roms',
  folder: '/roms',
  filename: 'Game (USA).nes',
  bytes: 1
};

function fixture(getCover: ArtworkProvider['getCover']) {
  const metadata = new Registry<MetadataProvider>();
  metadata.register({ id: 'metadata', name: 'Metadata', search: () => [], getMetadata: () => null });
  const artwork = new Registry<ArtworkProvider>();
  artwork.register({ id: 'artwork', name: 'Artwork', getCover, search: async () => [] });
  let status: MetadataCatalogueStatus = 'available';
  const catalogues = new Registry<MetadataCatalogueManager>();
  catalogues.register({
    id: 'metadata',
    name: 'Metadata',
    getCatalogueStatus: () => status,
    refreshCatalogue: async () => assert.fail('Unexpected catalogue refresh')
  });
  const operations = new LibraryOperations();
  const service = new CollectionEnrichment(
    {
      queryLibrary: (query) => {
        assert.equal(query.systemId, 'nes');
        return { items: [entry], total: 1 };
      }
    },
    { saveMetadata: () => assert.fail('Unexpected metadata write') }
  );
  const handlers = new Map<string, Parameters<IpcMain['handle']>[1]>();
  const shutdown = new AbortController();
  registerEnrichmentIpc(
    service,
    metadata,
    artwork,
    catalogues,
    { handle: (channel, handler) => void handlers.set(channel, handler) },
    operations,
    shutdown.signal
  );
  return {
    operations,
    shutdown,
    setStatus: (value: MetadataCatalogueStatus) => {
      status = value;
    },
    invoke: async (sender: Sender, channel: string, ...args: unknown[]) => {
      const handler = handlers.get(channel);
      assert.ok(handler, channel);
      return handler({ sender } as unknown as IpcMainInvokeEvent, ...args);
    }
  };
}

test('collection IPC validates providers and catalogue availability before processing games', async () => {
  const sender = new Sender(1);
  let calls = 0;
  const f = fixture(async () => {
    calls++;
    return null;
  });
  f.setStatus('missing');
  await assert.rejects(
    f.invoke(sender, channels.enrichCollection, request, 'job'),
    /Refresh the metadata catalogue/
  );
  assert.equal(calls, 0);
  f.operations.assertIdle();
  f.setStatus('available');
  await assert.rejects(
    f.invoke(sender, channels.enrichCollection, { ...request, systemId: '../unsafe' }, 'job'),
    /Invalid/
  );
  await assert.rejects(
    f.invoke(sender, channels.enrichCollection, { ...request, artworkProviderId: 'missing' }, 'job'),
    /Unknown registry/
  );
  await assert.rejects(f.invoke(sender, channels.enrichCollection, request, 'bad job'), /Invalid/);
  const result = (await f.invoke(sender, channels.enrichCollection, request, 'job')) as EnrichmentReceipt;
  assert.equal(result.processed, 1);
  assert.equal(result.unresolved, 1);
  assert.equal(calls, 1);
  assert.equal(sender.messages.length, 1);
  assert.equal(sender.messages[0][0], channels.onEnrichmentProgress);
  f.operations.assertIdle();
});

test('collection IPC serializes library mutation and cancels only the owning sender', async () => {
  const owner = new Sender(1);
  const other = new Sender(2);
  const f = fixture(async (_query, signal) => {
    assert.ok(signal);
    await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
    return null;
  });
  const pending = f.invoke(owner, channels.enrichCollection, request, 'job');
  await setImmediate();
  assert.throws(() => f.operations.assertIdle(), /Collection enrichment/);
  await assert.rejects(f.invoke(other, channels.enrichCollection, request, 'other'), /already running/);
  assert.equal(await f.invoke(other, channels.cancelEnrichment, 'job'), false);
  assert.equal(await f.invoke(owner, channels.cancelEnrichment, 'wrong'), false);
  assert.equal(await f.invoke(owner, channels.cancelEnrichment, 'job'), true);
  const result = (await pending) as EnrichmentReceipt;
  assert.equal(result.cancelled, true);
  assert.equal(result.processed, 0);
  assert.equal(owner.listenerCount('destroyed'), 0);
  f.operations.assertIdle();
});
