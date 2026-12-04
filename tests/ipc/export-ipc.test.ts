import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { ExportOptions, ExportPlan } from '../../src/contracts/plugins/export';
import { channels } from '../../src/ipc-channels';
import { Registry } from '../../src/main/components/registry';
import { registerExportIpc } from '../../src/main/ipc/export-ipc';
import type { Exporter } from '../../src/main/plugins/capabilities';

const options: ExportOptions = {
  source: null,
  destination: path.resolve('destination'),
  includeArtwork: false,
  overrides: {}
};
const fingerprint = 'a'.repeat(64);

function exporter(id: string, copied: number): Exporter {
  return {
    id,
    name: id,
    async preview(input): Promise<ExportPlan> {
      assert.equal(input.destination, options.destination);
      assert.equal(input.source, options.source);
      assert.equal(input.includeArtwork, options.includeArtwork);
      assert.deepEqual(Object.entries(input.overrides), []);
      return {
        destination: input.destination,
        files: [],
        systems: [id],
        warnings: [],
        conflicts: [],
        bytes: 0,
        fingerprint,
        skippedRoms: 0
      };
    },
    async execute(input, approved) {
      assert.equal(input.destination, options.destination);
      assert.equal(approved, fingerprint);
      return { copied };
    }
  };
}

function fixture(...entries: Exporter[]) {
  const registry = new Registry<Exporter>();
  entries.forEach((entry) => registry.register(entry));
  const handlers = new Map<string, Parameters<IpcMain['handle']>[1]>();
  registerExportIpc(
    registry,
    { handle: (channel, handler) => void handlers.set(channel, handler) },
    { showOpenDialog: async () => ({ canceled: false, filePaths: [options.destination] }) }
  );
  return async (channel: string, ...args: unknown[]): Promise<unknown> => {
    const handler = handlers.get(channel);
    assert.ok(handler, `Missing handler: ${channel}`);
    return handler({} as IpcMainInvokeEvent, ...args);
  };
}

test('export IPC dispatches preview and execution to the selected exporter', async () => {
  const invoke = fixture(exporter('first', 1), exporter('second', 2));
  const preview = (await invoke(channels.previewExport, 'second', options)) as ExportPlan;
  assert.deepEqual(preview.systems, ['second']);
  assert.deepEqual(await invoke(channels.runExport, 'second', options, fingerprint), { copied: 2 });
  assert.equal(await invoke(channels.chooseExportFolder), options.destination);
  await assert.rejects(invoke(channels.previewExport, 'missing', options), /Unknown exporter: missing\./);
  await assert.rejects(invoke(channels.runExport, 'missing', options, fingerprint), /Unknown exporter/);
  await assert.rejects(
    invoke(channels.runExport, 'first', options, 'invalid'),
    /Invalid preview confirmation/
  );
  await assert.rejects(invoke(channels.previewExport, 'first', null), /Invalid export request/);
  assert.deepEqual(await invoke(channels.runExport, 'first', options, fingerprint), { copied: 1 });
});

test('export IPC shares one execution lock across exporters and releases it on success or failure', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  let fail = true;
  const invoke = fixture(
    {
      ...exporter('first', 1),
      async execute() {
        await gate;
        return { copied: 1 };
      }
    },
    {
      ...exporter('second', 2),
      async execute() {
        calls++;
        if (fail) throw new Error('Export failed');
        return { copied: 2 };
      }
    }
  );
  const running = invoke(channels.runExport, 'first', options, fingerprint);
  try {
    await assert.rejects(
      invoke(channels.runExport, 'second', options, fingerprint),
      /Another configuration export is running/
    );
    assert.equal(calls, 0);
    const preview = (await invoke(channels.previewExport, 'second', options)) as ExportPlan;
    assert.deepEqual(preview.systems, ['second']);
  } finally {
    release();
    await running;
  }
  assert.deepEqual(await running, { copied: 1 });
  await assert.rejects(invoke(channels.runExport, 'second', options, fingerprint), /Export failed/);
  fail = false;
  assert.deepEqual(await invoke(channels.runExport, 'second', options, fingerprint), { copied: 2 });
  assert.equal(calls, 2);
});
