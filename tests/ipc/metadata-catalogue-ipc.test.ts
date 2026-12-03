import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent, OpenDialogReturnValue } from 'electron';
import { channels } from '../../src/ipc-channels';
import { Registry } from '../../src/main/components/registry';
import { registerMetadataCatalogueIpc } from '../../src/main/ipc/metadata-catalogue-ipc';
import type { MetadataCatalogueProvider } from '../../src/main/metadata';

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

function provider(id: string): MetadataCatalogueProvider {
  return {
    id,
    name: id,
    downloadInfo: { label: 'Download', description: 'Download catalogue' },
    importInfo: { label: 'Import', description: 'Import catalogue' },
    fileFormat: { name: 'XML', extensions: ['xml'] },
    download: async () => ({ message: `${id} downloaded` }),
    importFile: async () => ({ message: `${id} imported` })
  };
}

function fixture(...entries: MetadataCatalogueProvider[]) {
  const registry = new Registry<MetadataCatalogueProvider>();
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

test('catalogue discovery and import formats come directly from the selected provider', async () => {
  const first = provider('first');
  const f = fixture(first, provider('second'));
  const sender = new Sender(1);
  const list = (await f.invoke(sender, channels.listMetadataCatalogueProviders)) as {
    id: string;
    name: string;
    download: { label: string; description: string };
    import: { label: string; description: string };
  }[];
  assert.deepEqual(list.map(({ id }) => id), ['first', 'second']);
  assert.deepEqual(list[0], {
    id: 'first',
    name: 'first',
    download: first.downloadInfo,
    import: first.importInfo
  });
  list[0].download.label = 'Changed';
  assert.equal(first.downloadInfo.label, 'Download');
  assert.deepEqual(await f.invoke(sender, channels.importMetadataCatalogue, 'first', 'a'), {
    message: 'first imported'
  });
  assert.deepEqual(f.dialogCalls, [
    [{ properties: ['openFile'], filters: [{ name: 'XML', extensions: ['xml'] }] }]
  ]);
  await assert.rejects(
    f.invoke(sender, channels.importMetadataCatalogue, 'missing', 'b'),
    /Unknown metadata/
  );
  assert.equal(f.dialogCalls.length, 1);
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
        return { message: 'Imported' };
      }
    },
    provider('second')
  );
  let select!: (result: OpenDialogReturnValue) => void;
  f.setChooser(() => new Promise((resolve) => (select = resolve)));
  const pending = f.invoke(a, channels.importMetadataCatalogue, 'first', 'a');
  await assert.rejects(f.invoke(b, channels.downloadMetadataCatalogue, 'first', 'b'), /already running/);
  assert.deepEqual(await f.invoke(b, channels.downloadMetadataCatalogue, 'second', 'b'), {
    message: 'second downloaded'
  });
  assert.equal(await f.invoke(b, channels.cancelMetadataCatalogueUpdate, 'a'), false);
  assert.equal(await f.invoke(a, channels.cancelMetadataCatalogueUpdate, 'a'), true);
  select({ canceled: false, filePaths: ['/games.xml'] });
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(imports, 0);
  assert.deepEqual(await f.invoke(b, channels.downloadMetadataCatalogue, 'first', 'b'), {
    message: 'first downloaded'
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
        reportProgress('Working');
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
        });
      }
      return { message: 'Done' };
    }
  });
  const pending = f.invoke(a, channels.downloadMetadataCatalogue, 'first', 'a');
  assert.deepEqual(a.messages, [[channels.onMetadataCatalogueProgress, { jobId: 'a', message: 'Working' }]]);
  await assert.rejects(f.invoke(b, channels.importMetadataCatalogue, 'first', 'b'), /already running/);
  assert.equal(await f.invoke(a, channels.cancelMetadataCatalogueUpdate, 'a'), true);
  await assert.rejects(pending, /Cancelled/);
  assert.deepEqual(await f.invoke(b, channels.downloadMetadataCatalogue, 'first', 'b'), { message: 'Done' });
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
      return { message: 'Imported' };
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
    message: 'Imported'
  });
  assert.equal(imports, 1);
});
