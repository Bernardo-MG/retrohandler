import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent, OpenDialogReturnValue } from 'electron';
import { channels } from '../../src/ipc-channels';
import { Registry } from '../../src/main/components/registry';
import { registerMetadataCatalogueIpc } from '../../src/main/ipc/metadata-catalogue-ipc';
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
    fileFormat: { name: 'XML', extensions: ['xml'] },
    download: async () => ({ count: id === 'first' ? 1 : 2 }),
    importFile: async () => ({ count: 3 })
  };
}

function fixture(...entries: MetadataCatalogueManager[]) {
  const registry = new Registry<MetadataCatalogueManager>();
  entries.forEach((entry) => registry.register(entry));
  const handlers = new Map<string, Parameters<IpcMain['handle']>[1]>();
  let choose = async (): Promise<OpenDialogReturnValue> => ({ canceled: false, filePaths: ['/games.xml'] });
  const dialogCalls: unknown[][] = [];
  registerMetadataCatalogueIpc(
    registry,
    { handle: (channel, handler) => void handlers.set(channel, handler) },
    {
      showOpenDialog: async (...args: unknown[]) => {
        dialogCalls.push(args);
        return choose();
      }
    }
  );
  return {
    dialogCalls,
    setChooser: (next: typeof choose) => {
      choose = next;
    },
    invoke: async (sender: Sender, channel: string, ...args: unknown[]): Promise<unknown> => {
      const handler = handlers.get(channel);
      assert.ok(handler, `Missing handler: ${channel}`);
      return handler({ sender } as unknown as IpcMainInvokeEvent, ...args);
    }
  };
}

test('catalogue operations use the selected provider and its input format', async () => {
  const first = provider('first');
  const second: MetadataCatalogueManager = {
    ...provider('second'),
    fileFormat: { name: 'JSON', extensions: ['json'] },
    async importFile(file) {
      assert.equal(file, '/games.json');
      return { count: 4 };
    }
  };
  const f = fixture(first, second);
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
  assert.deepEqual(await f.invoke(sender, channels.importMetadataCatalogue, 'first', 'a'), {
    count: 3
  });
  f.setChooser(async () => ({ canceled: false, filePaths: ['/games.json'] }));
  assert.deepEqual(await f.invoke(sender, channels.importMetadataCatalogue, 'second', 'b'), { count: 4 });
  assert.deepEqual(await f.invoke(sender, channels.downloadMetadataCatalogue, 'first', 'c'), { count: 1 });
  assert.deepEqual(await f.invoke(sender, channels.downloadMetadataCatalogue, 'second', 'd'), { count: 2 });
  assert.deepEqual(f.dialogCalls, [
    [{ properties: ['openFile'], filters: [{ name: 'XML', extensions: ['xml'] }] }],
    [{ properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] }]
  ]);
  await assert.rejects(
    f.invoke(sender, channels.importMetadataCatalogue, 'missing', 'b'),
    /Unknown metadata/
  );
  assert.equal(f.dialogCalls.length, 2);
});

test('provider reservation spans file selection and is released on cancellation', async () => {
  const a = new Sender(1);
  const b = new Sender(2);
  let imports = 0;
  const f = fixture(
    {
      ...provider('first'),
      importFile: async () => {
        imports++;
        return { count: 3 };
      }
    },
    provider('second')
  );
  let select!: (result: OpenDialogReturnValue) => void;
  f.setChooser(() => new Promise((resolve) => (select = resolve)));
  const pending = f.invoke(a, channels.importMetadataCatalogue, 'first', 'a');
  await assert.rejects(f.invoke(b, channels.downloadMetadataCatalogue, 'first', 'b'), /already running/);
  assert.deepEqual(await f.invoke(b, channels.downloadMetadataCatalogue, 'second', 'b'), {
    count: 2
  });
  assert.equal(await f.invoke(b, channels.cancelMetadataCatalogueUpdate, 'a'), false);
  assert.equal(await f.invoke(a, channels.cancelMetadataCatalogueUpdate, 'a'), true);
  select({ canceled: false, filePaths: ['/games.xml'] });
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(imports, 0);
  assert.deepEqual(await f.invoke(b, channels.downloadMetadataCatalogue, 'first', 'b'), {
    count: 1
  });
});

test('catalogue execution forwards progress and cancellation, and releases a failed provider', async () => {
  const a = new Sender(1);
  const b = new Sender(2);
  let runs = 0;
  const f = fixture({
    ...provider('first'),
    async download({ signal, reportProgress }) {
      if (++runs === 1) {
        reportProgress({ phase: 'download', processed: 1024, total: 2048, unit: 'bytes' });
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
        });
      }
      return { count: 42 };
    }
  });
  const pending = f.invoke(a, channels.downloadMetadataCatalogue, 'first', 'a');
  assert.deepEqual(a.messages, [
    [
      channels.onMetadataCatalogueProgress,
      { jobId: 'a', progress: { phase: 'download', processed: 1024, total: 2048, unit: 'bytes' } }
    ]
  ]);
  await assert.rejects(f.invoke(b, channels.importMetadataCatalogue, 'first', 'b'), /already running/);
  assert.equal(await f.invoke(a, channels.cancelMetadataCatalogueUpdate, 'a'), true);
  await assert.rejects(pending, /Cancelled/);
  assert.deepEqual(await f.invoke(b, channels.downloadMetadataCatalogue, 'first', 'b'), { count: 42 });
});

test('catalogue import validates selected paths and ignores dismissed dialogs', async () => {
  const sender = new Sender(1);
  let imports = 0;
  const f = fixture({
    ...provider('first'),
    async importFile(file, { signal }) {
      assert.equal(file, '/games.xml');
      assert.equal(signal.aborted, false);
      imports++;
      return { count: 3 };
    }
  });
  for (const file of ['', '  ', 'invalid\0file']) {
    f.setChooser(async () => ({ canceled: false, filePaths: [file] }));
    await assert.rejects(
      f.invoke(sender, channels.importMetadataCatalogue, 'first', 'a'),
      /valid catalogue input/
    );
  }
  for (const selection of [
    { canceled: true, filePaths: ['/games.xml'] },
    { canceled: false, filePaths: [] }
  ]) {
    f.setChooser(async () => selection);
    assert.equal(await f.invoke(sender, channels.importMetadataCatalogue, 'first', 'a'), null);
  }
  assert.equal(imports, 0);
  await assert.rejects(
    f.invoke(sender, channels.downloadMetadataCatalogue, '../bad', 'a'),
    /Invalid registry ID/
  );
  await assert.rejects(
    f.invoke(sender, channels.downloadMetadataCatalogue, 'first', 'bad job'),
    /Invalid metadata/
  );
  await assert.rejects(
    f.invoke(sender, channels.downloadMetadataCatalogue, 'missing', 'a'),
    /Unknown metadata/
  );
  f.setChooser(async () => ({ canceled: false, filePaths: ['/games.xml'] }));
  assert.deepEqual(await f.invoke(sender, channels.importMetadataCatalogue, 'first', 'a'), {
    count: 3
  });
  assert.equal(imports, 1);
});
