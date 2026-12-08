import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { test } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent, OpenDialogReturnValue } from 'electron';
import { channels } from '../../src/ipc-channels';
import { registerIdentificationIpc } from '../../src/main/ipc/identification-ipc';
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

const source = path.resolve('roms');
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
  registerIdentificationIpc(
    {
      importDat: () => {
        imports++;
        if (imports === 2) {
          return Promise.reject(new Error('Import failed'));
        }
        return imported.promise;
      },
      identifySource: (_source, options) => {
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
      }
    },
    {
      listRomSources: () => [
        { rootPath: source, systemId: 'nes', system: 'NES', label: 'Games', scannedAt: '', gameCount: 0, ignored: 0, warningCount: 0 }
      ]
    },
    { handle: (channel, handler) => void handlers.set(channel, handler) },
    { showOpenDialog: () => choice }
  );
  async function invoke(sender: Sender, channel: string, ...args: unknown[]): Promise<unknown> {
    const handler = handlers.get(channel);
    assert.ok(handler, `Missing handler: ${channel}`);
    return handler({ sender } as unknown as IpcMainInvokeEvent, ...args);
  }
  const a = new Sender(1);
  const b = new Sender(2);
  const importing = invoke(a, channels.importDat);
  await assert.rejects(invoke(b, channels.identifySource, source, 'b'), /already running/);
  assert.equal(imports, 0);
  selection.resolve({ canceled: false, filePaths: [path.resolve('games.dat')] });
  await assert.rejects(invoke(b, channels.importDat), /already running/);
  assert.equal(imports, 1);
  imported.resolve({ name: 'DAT', count: 1 });
  assert.deepEqual(await importing, { name: 'DAT', count: 1 });
  const identifying = invoke(a, channels.identifySource, source, 'a');
  await assert.rejects(invoke(b, channels.importDat), /already running/);
  await assert.rejects(invoke(b, channels.identifySource, source, 'b'), /already running/);
  assert.equal(identifications, 1);
  identified.resolve(receipt);
  assert.deepEqual(await identifying, receipt);
  assert.deepEqual(await invoke(b, channels.identifySource, source, 'b'), receipt);

  choice = Promise.resolve({ canceled: true, filePaths: [] });
  assert.equal(await invoke(a, channels.importDat), null);
  choice = selection.promise;
  await assert.rejects(invoke(a, channels.importDat), /Import failed/);

  const cancelled = invoke(a, channels.identifySource, source, 'c');
  const rejected = assert.rejects(cancelled, /Identification cancelled/);
  assert.equal(await invoke(b, channels.cancelIdentification, 'c'), false);
  assert.equal(await invoke(a, channels.cancelIdentification, 'c'), true);
  await rejected;
  assert.deepEqual(await invoke(b, channels.identifySource, source, 'd'), receipt);
});
