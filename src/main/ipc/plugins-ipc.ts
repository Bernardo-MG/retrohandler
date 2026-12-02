import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { RegistryView } from '../components/registry';
import type { PluginConfiguration } from '../plugins/plugin-configuration';
import { listPluginConfigurations, requirePluginConfiguration } from '../plugins/plugin-configuration-access';
import { parseRegistryId } from './validation';

export function registerPluginConfigurationsIpc(configurations: RegistryView<PluginConfiguration>): void {
  ipcMain.handle(channels.listPluginConfigurations, () => listPluginConfigurations(configurations));
  ipcMain.handle(channels.getPluginConfiguration, (_event, id: unknown) =>
    requirePluginConfiguration(configurations, parseRegistryId(id)).snapshot()
  );
  ipcMain.handle(channels.savePluginConfiguration, (_event, id: unknown, value: unknown) =>
    requirePluginConfiguration(configurations, parseRegistryId(id)).save(value)
  );
  ipcMain.handle(channels.resetPluginConfiguration, (_event, id: unknown) =>
    requirePluginConfiguration(configurations, parseRegistryId(id)).reset()
  );
}
