import { ExportWorkflowService } from '../../src/main/services/export-workflow-service';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { test } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { ExportOptions, ExportReview } from '../../src/contracts/plugins/export';
import { channels } from '../../src/contracts/ipc-channels';
import { Registry } from '../../src/main/components/registry';
import { LibraryOperations } from '../../src/main/services/library';
import { registerExportIpc } from '../../src/main/ipc/export-ipc';
import { ExportService, ExportInputPreparer, type ExportSelection } from '../../src/main/plugins/export';
import { protectedRoots } from '../helpers/protected-roots';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';

type ExportWorkflow = Pick<ExportService, 'id' | 'name' | 'prepare' | 'plan' | 'execute'>;

const options: ExportOptions = {
  systemId: null,
  destination: path.resolve('destination'),
  includeArtwork: false,
  overrides: {}
};

class Sender extends EventEmitter {
  private destroyed = false;

  constructor(readonly id: number) {
    super();
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public destroy(): void {
    this.destroyed = true;
    this.emit('destroyed');
  }
}

function selection(copied: number): ExportSelection {
  return {
    validation: { exportableRoms: copied, skippedRoms: 0, warnings: [], collisions: [] },
    references: new Map(),
    destination: new FileDestination(options.destination),
    includeArtwork: false
  };
}

function workflow(id: string, copied: number, write = async () => ({ copied })): ExportWorkflow {
  return {
    id,
    name: id,
    async prepare(input) {
      assert.deepEqual({ ...input, overrides: { ...input.overrides } }, options);
      return selection(copied);
    },
    plan(_, selections) {
      assert.deepEqual({ ...selections }, {});
      return { folders: [], warnings: [], skippedRoms: 0 };
    },
    execute: write
  };
}

function fixture(...entries: ExportWorkflow[]) {
  const registry = new Registry<ExportService>();
  for (const entry of entries) {
    const service = new ExportService(
      new ExportInputPreparer(
        { selectExportEntries: () => assert.fail('Unexpected library query') },
        protectedRoots()
      ),
      { id: entry.id, name: entry.name, export: async () => assert.fail('Unexpected folder export') },
      {
        validate: () => assert.fail('Unexpected export validation'),
        validateFolderExport: () => assert.fail('Unexpected folder validation')
      }
    );
    registry.register(Object.assign(service, entry));
  }
  const handlers = new Map<string, Parameters<IpcMain['handle']>[1]>();
  const operations = new LibraryOperations();
  registerExportIpc(
    new ExportWorkflowService(registry),
    { handle: (channel, handler) => void handlers.set(channel, handler) },
    { showOpenDialog: async () => ({ canceled: false, filePaths: [options.destination] }) },
    operations
  );
  const sender = new Sender(1);
  const other = new Sender(2);
  async function invoke(owner: Sender, channel: string, ...args: unknown[]): Promise<unknown> {
    const handler = handlers.get(channel);
    assert.ok(handler, `Missing handler: ${channel}`);
    return handler({ sender: owner } as unknown as IpcMainInvokeEvent, ...args);
  }
  return {
    sender,
    operations,
    invoke: (channel: string, ...args: unknown[]) => invoke(sender, channel, ...args),
    other: (channel: string, ...args: unknown[]) => invoke(other, channel, ...args),
    prepare: async (id: string) => (await invoke(sender, channels.prepareExport, id, options)) as ExportReview
  };
}

test('export IPC prepares the selected exporter and executes its captured preparation once', async () => {
  let preparations = 0;
  const second = workflow('second', 2);
  const { invoke, prepare } = fixture(workflow('first', 1), {
    ...second,
    async prepare(input) {
      preparations++;
      return second.prepare(input);
    }
  });
  assert.deepEqual(await invoke(channels.listExporters), [
    { id: 'first', name: 'first' },
    { id: 'second', name: 'second' }
  ]);
  const { preparationId, ...validation } = await prepare('second');
  assert.deepEqual(validation, { exportableRoms: 2, skippedRoms: 0, warnings: [], collisions: [] });
  assert.equal(preparations, 1);
  assert.deepEqual(await invoke(channels.runExport, preparationId, {}), { copied: 2 });
  assert.equal(preparations, 1);
  await assert.rejects(invoke(channels.runExport, preparationId, {}), /preparation is missing/);
  await assert.rejects(invoke(channels.prepareExport, 'missing', options), /Unknown exporter/);
  await assert.rejects(invoke(channels.prepareExport, 'first', null), /Invalid export request/);
  assert.equal(await invoke(channels.chooseExportFolder), options.destination);
});

test('export IPC rejects invalid options before invoking an exporter', async () => {
  const { invoke } = fixture({
    ...workflow('first', 1),
    prepare: async () => assert.fail('Invalid options must not reach the exporter')
  });
  await assert.rejects(
    invoke(channels.prepareExport, 'first', { ...options, systemId: '/roms' }),
    /Invalid export options/
  );
  await assert.rejects(
    invoke(channels.prepareExport, 'first', { ...options, overrides: { nes: '' } }),
    /Invalid system mapping/
  );
});

test('export IPC passes exporter-specific mappings through unchanged', async () => {
  const overrides = { nes: '../escape', snes: 'Super Nintendo' };
  const { invoke } = fixture({
    ...workflow('first', 1),
    async prepare(input) {
      assert.deepEqual({ ...input.overrides }, overrides);
      return selection(1);
    }
  });
  const review = (await invoke(channels.prepareExport, 'first', { ...options, overrides })) as ExportReview;
  assert.equal(review.exportableRoms, 1);
  await invoke(channels.discardExport, review.preparationId);
});

test('export IPC restricts preparations to their owner and discards cancelled preparations', async () => {
  const { invoke, prepare, other, sender } = fixture(workflow('first', 1), workflow('second', 2));
  const first = await prepare('first');
  await assert.rejects(other(channels.runExport, first.preparationId, {}), /preparation is missing/);
  await other(channels.discardExport, first.preparationId);
  const second = await prepare('second');
  assert.equal(sender.listenerCount('destroyed'), 1);
  await assert.rejects(invoke(channels.runExport, first.preparationId, {}), /preparation is missing/);
  await invoke(channels.discardExport, second.preparationId);
  assert.equal(sender.listenerCount('destroyed'), 0);
  await assert.rejects(invoke(channels.runExport, second.preparationId, {}), /preparation is missing/);
  const third = await prepare('first');
  sender.destroy();
  await assert.rejects(invoke(channels.runExport, third.preparationId, {}), /preparation is missing/);
  assert.equal(sender.listenerCount('destroyed'), 0);
});

test('export IPC rejects unprepared requests and invalid selections without writing', async () => {
  let writes = 0;
  const { invoke, prepare } = fixture(workflow('first', 1, async () => ({ copied: ++writes })));
  await assert.rejects(invoke(channels.runExport, 'unknown', {}), /preparation is missing/);
  const review = await prepare('first');
  await assert.rejects(
    invoke(channels.runExport, review.preparationId, null),
    /Invalid export collision selections/
  );
  await assert.rejects(invoke(channels.runExport, review.preparationId, {}), /preparation is missing/);
  assert.equal(writes, 0);
});

test('export IPC holds one execution lock and releases it after success or failure', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  let fail = true;
  const { invoke, prepare } = fixture(
    workflow('first', 1, async () => {
      await gate;
      return { copied: 1 };
    }),
    workflow('second', 2, async () => {
      calls++;
      if (fail) throw new Error('Export failed');
      return { copied: 2 };
    })
  );
  const first = await prepare('first');
  const running = invoke(channels.runExport, first.preparationId, {});
  try {
    await assert.rejects(prepare('second'), /Another configuration export is running/);
    assert.equal(calls, 0);
  } finally {
    release();
    await running;
  }
  assert.deepEqual(await running, { copied: 1 });
  const second = await prepare('second');
  await assert.rejects(invoke(channels.runExport, second.preparationId, {}), /Export failed/);
  fail = false;
  const retry = await prepare('second');
  assert.deepEqual(await invoke(channels.runExport, retry.preparationId, {}), { copied: 2 });
  assert.equal(calls, 2);
});

test('export IPC passes explicit choices to the captured preparation before executing', async () => {
  const path = 'roms/nes/game.zip';
  const candidates = [
    { id: 'first', source: '/a', path: '/a/Game.zip' },
    { id: 'second', source: '/b', path: '/b/Game.zip' }
  ];
  const { invoke, prepare } = fixture({
    ...workflow('first', 1),
    prepare: async () => ({
      ...selection(1),
      validation: { exportableRoms: 1, skippedRoms: 1, warnings: [], collisions: [{ path, candidates }] }
    }),
    plan(_, selections) {
      assert.deepEqual({ ...selections }, { [path]: 'second' });
      return { folders: [], warnings: [], skippedRoms: 1 };
    },
    execute: async (plan) => ({ copied: 1, skippedRoms: plan.skippedRoms })
  });
  const review = await prepare('first');
  assert.deepEqual(review.collisions, [{ path, candidates }]);
  assert.deepEqual(await invoke(channels.runExport, review.preparationId, { [path]: 'second' }), {
    copied: 1,
    skippedRoms: 1
  });
});

test('export execution cannot overlap a library mutation and retains its preparation on conflict', async () => {
  const { invoke, prepare, operations } = fixture(workflow('first', 1));
  const { preparationId } = await prepare('first');
  await operations.run('ROM scan', async () => {
    await assert.rejects(invoke(channels.runExport, preparationId, {}), /already running: ROM scan/);
  });
  assert.deepEqual(await invoke(channels.runExport, preparationId, {}), { copied: 1 });
});

test('export IPC consumes a preparation when planning fails and permits a fresh preparation', async () => {
  let fail = true;
  const entry = workflow('first', 1);
  const { invoke, prepare } = fixture({
    ...entry,
    plan(selection, selections) {
      if (fail) throw new Error('Planning failed');
      return entry.plan(selection, selections);
    }
  });
  const first = await prepare('first');
  await assert.rejects(invoke(channels.runExport, first.preparationId, {}), /Planning failed/);
  await assert.rejects(invoke(channels.runExport, first.preparationId, {}), /preparation is missing/);
  fail = false;
  const second = await prepare('first');
  assert.deepEqual(await invoke(channels.runExport, second.preparationId, {}), { copied: 1 });
});

test('export preparation holds the library lock while capturing and validating its selection', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const entry = workflow('first', 1);
  const { prepare, operations, invoke } = fixture({
    ...entry,
    async prepare(input) {
      await gate;
      return entry.prepare(input);
    }
  });
  await operations.run('ROM scan', async () => {
    await assert.rejects(prepare('first'), /already running: ROM scan/);
  });
  const preparing = prepare('first');
  try {
    assert.throws(() => operations.assertIdle(), /configuration export preparation/);
    await assert.rejects(
      operations.run('ROM scan', async () => {}),
      /configuration export preparation/
    );
  } finally {
    release();
  }
  const review = await preparing;
  operations.assertIdle();
  assert.deepEqual(await invoke(channels.runExport, review.preparationId, {}), { copied: 1 });
});
