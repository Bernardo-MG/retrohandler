import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../src/contracts/ipc-channels';
import { Registry } from '../../src/main/components/registry';
import { registerMetadataCatalogueIpc } from '../../src/main/metadata/metadata-catalogue-ipc';
import type { MetadataCatalogueManager } from '../../src/main/plugins/capabilities';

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

function provider(id: string): MetadataCatalogueManager {
  return {
    id,
    name: id,
    getCatalogueStatus: () => (id === 'first' ? 'missing' : 'available'),
    refreshCatalogue: async () => ({ count: id === 'first' ? 1 : 2 })
  };
}

function fixture(...entries: MetadataCatalogueManager[]) {
  return fixtureWithConfirmation(async () => true, ...entries);
}

function fixtureWithConfirmation(confirm: () => Promise<boolean>, ...entries: MetadataCatalogueManager[]) {
  const registry = new Registry<MetadataCatalogueManager>();
  entries.forEach((entry) => registry.register(entry));
  const handlers = new Map<string, Parameters<IpcMain['handle']>[1]>();
  registerMetadataCatalogueIpc(
    registry,
    { handle: (channel, handler) => void handlers.set(channel, handler) },
    new AbortController().signal,
    confirm
  );
  return {
    invoke: async (sender: Sender, channel: string, ...args: unknown[]): Promise<unknown> => {
      const handler = handlers.get(channel);
      assert.ok(handler, `Missing handler: ${channel}`);
      return handler({ sender } as unknown as IpcMainInvokeEvent, ...args);
    }
  };
}

test('catalogue refresh uses the selected provider', async () => {
  const first = provider('first');
  const f = fixture(first, provider('second'));
  const sender = new Sender(1);
  const list = (await f.invoke(sender, channels.listMetadataCatalogueProviders)) as {
    id: string;
    name: string;
  }[];
  assert.deepEqual(list, [
    { id: 'first', name: 'first' },
    { id: 'second', name: 'second' }
  ]);
  list[0].name = 'Changed';
  assert.equal(first.name, 'first');
  assert.equal(await f.invoke(sender, channels.getMetadataCatalogueStatus, 'first'), 'missing');
  assert.equal(await f.invoke(sender, channels.getMetadataCatalogueStatus, 'second'), 'available');
  assert.deepEqual(await f.invoke(sender, channels.refreshMetadataCatalogue, 'first', 'a'), { count: 1 });
  assert.deepEqual(await f.invoke(sender, channels.refreshMetadataCatalogue, 'second', 'b'), { count: 2 });
});

test('catalogue execution forwards progress and cancellation, and releases a failed provider', async () => {
  const a = new Sender(1);
  const b = new Sender(2);
  let runs = 0;
  const f = fixture(
    {
      ...provider('first'),
      async refreshCatalogue({ signal, reportProgress }) {
        if (++runs === 1) {
          reportProgress({ phase: 'download', processed: 1024, total: 2048, unit: 'bytes' });
          await new Promise<void>((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
          });
        }
        return { count: 42 };
      }
    },
    provider('second')
  );
  const pending = f.invoke(a, channels.refreshMetadataCatalogue, 'first', 'a');
  assert.deepEqual(a.messages, [
    [
      channels.onMetadataCatalogueProgress,
      { jobId: 'a', progress: { phase: 'download', processed: 1024, total: 2048, unit: 'bytes' } }
    ]
  ]);
  await assert.rejects(f.invoke(b, channels.refreshMetadataCatalogue, 'first', 'b'), /already running/);
  assert.deepEqual(await f.invoke(b, channels.refreshMetadataCatalogue, 'second', 'b'), { count: 2 });
  assert.equal(await f.invoke(b, channels.cancelMetadataCatalogueUpdate, 'a'), false);
  assert.equal(await f.invoke(a, channels.cancelMetadataCatalogueUpdate, 'a'), true);
  await assert.rejects(pending, /Cancelled/);
  assert.deepEqual(await f.invoke(b, channels.refreshMetadataCatalogue, 'first', 'b'), { count: 42 });
});

test('catalogue refresh validates provider and job IDs', async () => {
  const sender = new Sender(1);
  const f = fixture(provider('first'));
  await assert.rejects(
    f.invoke(sender, channels.getMetadataCatalogueStatus, '../bad'),
    /Invalid registry ID/
  );
  await assert.rejects(f.invoke(sender, channels.getMetadataCatalogueStatus, 'missing'), /Unknown metadata/);
  await assert.rejects(
    f.invoke(sender, channels.refreshMetadataCatalogue, '../bad', 'a'),
    /Invalid registry ID/
  );
  await assert.rejects(
    f.invoke(sender, channels.refreshMetadataCatalogue, 'first', 'bad job'),
    /Invalid metadata/
  );
  await assert.rejects(
    f.invoke(sender, channels.refreshMetadataCatalogue, 'missing', 'a'),
    /Unknown metadata/
  );
  assert.deepEqual(await f.invoke(sender, channels.refreshMetadataCatalogue, 'first', 'a'), { count: 1 });
});

test('catalogue cleanup reserves the provider during confirmation and respects cancellation', async () => {
  const sender = new Sender(1);
  let removed = 0;
  let answer!: (value: boolean) => void;
  const confirmation = new Promise<boolean>((resolve) => {
    answer = resolve;
  });
  const f = fixtureWithConfirmation(() => confirmation, {
    ...provider('first'),
    clearCatalogue: () => {
      removed++;
      return true;
    }
  });
  const pending = f.invoke(sender, channels.clearMetadataCatalogue, 'first');
  await assert.rejects(f.invoke(sender, channels.refreshMetadataCatalogue, 'first', 'a'), /already running/);
  answer(false);
  assert.equal(await pending, false);
  assert.equal(removed, 0);
  assert.deepEqual(await f.invoke(sender, channels.refreshMetadataCatalogue, 'first', 'a'), { count: 1 });
});

test('confirmed catalogue cleanup invokes only the selected supported provider', async () => {
  const sender = new Sender(1);
  let removed = 0;
  const f = fixture(provider('first'), {
    ...provider('second'),
    clearCatalogue: () => {
      removed++;
      return true;
    }
  });
  await assert.rejects(f.invoke(sender, channels.clearMetadataCatalogue, 'first'), /does not support/);
  assert.equal(await f.invoke(sender, channels.clearMetadataCatalogue, 'second'), true);
  assert.equal(removed, 1);
});
