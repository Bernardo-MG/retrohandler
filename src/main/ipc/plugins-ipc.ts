import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { PluginManagementService } from '../plugins/plugin-management-service';
import { parseCapabilityId } from './validation';

export function registerPluginsIpc(service: PluginManagementService): void {
  ipcMain.handle(channels.listPlugins, () => service.list());
  ipcMain.handle(channels.getPluginConfiguration, (_event, id: unknown) =>
    service.getConfiguration(parseCapabilityId(id))
  );
  ipcMain.handle(channels.savePluginConfiguration, (_event, id: unknown, value: unknown) =>
    service.saveConfiguration(parseCapabilityId(id), value)
  );
  ipcMain.handle(channels.resetPluginConfiguration, (_event, id: unknown) =>
    service.resetConfiguration(parseCapabilityId(id))
  );
}
