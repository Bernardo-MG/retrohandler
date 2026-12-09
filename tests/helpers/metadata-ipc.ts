import assert from 'node:assert/strict';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { LibraryOperations } from '../../src/main/services/library';
import { registerMetadataIpc } from '../../src/main/ipc/metadata-ipc';

export function metadataIpc(dependencies: Parameters<typeof registerMetadataIpc>[0]) {
  const handlers = new Map<string, Parameters<IpcMain['handle']>[1]>();
  registerMetadataIpc(
    dependencies,
    { handle: (channel, handler) => void handlers.set(channel, handler) },
    new LibraryOperations()
  );
  return async <T>(channel: string, ...args: unknown[]): Promise<T> => {
    const handler = handlers.get(channel);
    assert.ok(handler, `Missing handler: ${channel}`);
    return (await handler({} as IpcMainInvokeEvent, ...args)) as T;
  };
}
