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
  await assert.rejects(f.invoke(sender, channels.clearMetadataCatalogue, 'first'), /already running/);
  answer(false);
  assert.equal(await pending, false);
  assert.equal(removed, 0);
  assert.equal(await f.invoke(sender, channels.clearMetadataCatalogue, 'first'), false);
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
