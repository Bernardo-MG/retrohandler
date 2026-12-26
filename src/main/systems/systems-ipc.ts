import type { IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { SystemConfigurationStore } from './system-configuration-store';

import type { LibraryOperations } from '../library/library-operations';

export function registerSystemsIpc(
  store: SystemConfigurationStore,
  ipcMain: Pick<IpcMain, 'handle'>,
  operations: LibraryOperations,
  referencedSystems: () => readonly string[]
): void {
  ipcMain.handle(channels.getSystemConfiguration, () => store.snapshot());
  ipcMain.handle(channels.saveSystemConfiguration, (_event, value: unknown) => {
    operations.assertIdle();
    return store.save(value, referencedSystems());
  });
  ipcMain.handle(channels.resetSystemConfiguration, () => {
    operations.assertIdle();
    return store.reset(referencedSystems());
  });
}
