import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { MappingConfigurationSnapshot, PluginConfigurationInfo } from '../../contracts/plugins/contracts';
import type { RegistryView } from '../components/registry';
import type { PluginConfiguration } from '../plugins/plugin-configuration';
import { parseRegistryId } from './validation';

export function registerPluginConfigurationsIpc(
  configurations: RegistryView<PluginConfiguration<MappingConfigurationSnapshot>>
): void {
  function configuration(id: unknown): PluginConfiguration<MappingConfigurationSnapshot> {
    const pluginId = parseRegistryId(id);
    return configurations.require(pluginId, `Plugin ${pluginId} has no editable configuration.`);
  }

  ipcMain.handle(channels.listPluginConfigurations, (): PluginConfigurationInfo[] =>
    configurations.identities()
  );
  ipcMain.handle(channels.getPluginConfiguration, (_event, id: unknown) => configuration(id).snapshot());
  ipcMain.handle(channels.savePluginConfiguration, (_event, id: unknown, value: unknown) =>
    configuration(id).save(value)
  );
  ipcMain.handle(channels.resetPluginConfiguration, (_event, id: unknown) => configuration(id).reset());
}
