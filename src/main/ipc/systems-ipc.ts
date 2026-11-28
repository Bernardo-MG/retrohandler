import { ipcMain } from 'electron';
import type { SystemConfigurationStore } from '../systems/system-configuration-store';

export function registerSystemsIpc(store: SystemConfigurationStore): void {
  ipcMain.handle('systems:get', () => store.snapshot());
  ipcMain.handle('systems:save', (_event, value: unknown) => store.save(value));
  ipcMain.handle('systems:reset', () => store.reset());
}
