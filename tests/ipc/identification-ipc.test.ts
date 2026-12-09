import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { test } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent, OpenDialogReturnValue } from 'electron';
import { channels } from '../../src/ipc-channels';
import { LibraryOperations } from '../../src/main/services/library';
import { registerIdentificationIpc } from '../../src/main/ipc/identification-ipc';
import { IdentificationService } from '../../src/main/identification';
import { DatReader } from '../../src/main/identification/dat/dat-reader';
import { RomFingerprintReader } from '../../src/main/identification/rom/rom-fingerprint-reader';
import type { IdentificationReceipt } from '../../src/shared';

class Sender extends EventEmitter {
  constructor(readonly id: number) {
    super();
  }
  isDestroyed(): boolean {
    return false;
  }
  send(): void {}
}

const systemId = 'nes';
const receipt: IdentificationReceipt = {
  processed: 0,
  verified: 0,
  probable: 0,
  ambiguous: 0,
  unknown: 0,
  unsupported: 0,
  errors: 0
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}

test('identification IPC prevents overlapping DAT and identification requests until completion', async () => {
  const handlers = new Map<string, Parameters<IpcMain['handle']>[1]>();
  const selection = deferred<OpenDialogReturnValue>();
  const imported = deferred<{ name: string; count: number }>();
  const identified = deferred<IdentificationReceipt>();
  let imports = 0;
  let identifications = 0;
  let choice = selection.promise;
  const service = new IdentificationService(
    {
      importDat: () => assert.fail('Unexpected DAT persistence'),
      entriesForIdentification: () => assert.fail('Unexpected library query'),
      cachedFingerprint: () => assert.fail('Unexpected cache lookup'),
      matchFingerprint: () => assert.fail('Unexpected fingerprint match'),
      saveIdentification: () => assert.fail('Unexpected identification persistence')
    },
    new RomFingerprintReader([]),
    new DatReader()
  );
  service.importDat = () => {
    imports++;
    if (imports === 2) {
      return Promise.reject(new Error('Import failed'));
    }
    return imported.promise;
  };
  service.identifySystem = (_systemId, options) => {
    identifications++;
    if (identifications === 3) {
      const signal = options?.signal;
      assert.ok(signal);
      return new Promise<IdentificationReceipt>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('Identification cancelled.')), {
          once: true
        });
      });
    }
    return identified.promise;
  };
  const operations = new LibraryOperations();
  registerIdentificationIpc(
    service,
    {
      listSystems: () => [{ systemId, count: 0 }]
    },
    { handle: (channel, handler) => void handlers.set(channel, handler) },
    {
      showOpenDialog: () => choice,
      showMessageBox: async () => assert.fail('Unexpected replacement prompt')
    },
    operations,
    new AbortController().signal
  );
  async function invoke(sender: Sender, channel: string, ...args: unknown[]): Promise<unknown> {
    const handler = handlers.get(channel);
    assert.ok(handler, `Missing handler: ${channel}`);
    return handler({ sender } as unknown as IpcMainInvokeEvent, ...args);
  }
  const a = new Sender(1);
  const b = new Sender(2);
  const importing = invoke(a, channels.importDat);
  await assert.rejects(invoke(b, channels.identifySystem, systemId, 'b'), /already running/);
  assert.equal(imports, 0);
  selection.resolve({ canceled: false, filePaths: [path.resolve('games.dat')] });
  await assert.rejects(invoke(b, channels.importDat), /already running/);
  assert.equal(imports, 1);
  imported.resolve({ name: 'DAT', count: 1 });
  assert.deepEqual(await importing, { name: 'DAT', count: 1 });
  const identifying = invoke(a, channels.identifySystem, systemId, 'a');
  assert.throws(() => operations.assertIdle(), /ROM identification/);
  await assert.rejects(
    operations.run('ROM scan', async () => assert.fail('Conflicting scan ran')),
    /already running/
  );
  await assert.rejects(invoke(b, channels.importDat), /already running/);
  await assert.rejects(invoke(b, channels.identifySystem, systemId, 'b'), /already running/);
  assert.equal(identifications, 1);
  identified.resolve(receipt);
  assert.deepEqual(await identifying, receipt);
  operations.assertIdle();
  assert.deepEqual(await invoke(b, channels.identifySystem, systemId, 'b'), receipt);

  choice = Promise.resolve({ canceled: true, filePaths: [] });
  assert.equal(await invoke(a, channels.importDat), null);
  choice = selection.promise;
  await assert.rejects(invoke(a, channels.importDat), /Import failed/);

  const cancelled = invoke(a, channels.identifySystem, systemId, 'c');
  const rejected = assert.rejects(cancelled, /Identification cancelled/);
  assert.equal(await invoke(b, channels.cancelIdentification, 'c'), false);
  assert.equal(await invoke(a, channels.cancelIdentification, 'c'), true);
  await rejected;
  assert.deepEqual(await invoke(b, channels.identifySystem, systemId, 'd'), receipt);
});
