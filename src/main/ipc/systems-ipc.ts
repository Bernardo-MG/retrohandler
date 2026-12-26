import type { IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { SystemConfigurationStore } from '../systems/system-configuration-store';

export function registerSystemsIpc(store: SystemConfigurationStore, ipcMain: Pick<IpcMain, 'handle'>): void {
  ipcMain.handle(channels.getSystemConfiguration, () => store.snapshot());
  ipcMain.handle(channels.saveSystemConfiguration, (_event, value: unknown) => store.save(value));
  ipcMain.handle(channels.resetSystemConfiguration, () => store.reset());
}
