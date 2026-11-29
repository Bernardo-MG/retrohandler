import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { SystemConfigurationStore } from '../systems/system-configuration-store';

export function registerSystemsIpc(store: SystemConfigurationStore): void {
  ipcMain.handle(channels.getSystemConfiguration, () => store.snapshot());
  ipcMain.handle(channels.saveSystemConfiguration, (_event, value: unknown) => store.save(value));
  ipcMain.handle(channels.resetSystemConfiguration, () => store.reset());
}
