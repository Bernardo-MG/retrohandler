import type { IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { MappingConfigurationSnapshot } from '../../contracts/plugins/configuration';
import type { PluginInfo } from '../../contracts/plugins/plugin-info';
import type { RegistryIdentity } from '../../contracts/registry-identity';
import type { RegistryView } from '../components/registry';
import type { PluginConfiguration } from './configuration/plugin-configuration';
import { parseRegistryId } from '../ipc/validation';

export function registerPluginConfigurationsIpc(
  configurations: RegistryView<PluginConfiguration<MappingConfigurationSnapshot>>,
  ipcMain: Pick<IpcMain, 'handle'>,
  listPlugins: () => PluginInfo[]
): void {
  function configuration(id: unknown): PluginConfiguration<MappingConfigurationSnapshot> {
    const pluginId = parseRegistryId(id);
    return configurations.require(pluginId, `Plugin ${pluginId} has no editable configuration.`);
  }

  ipcMain.handle(channels.listPlugins, () => listPlugins());
  ipcMain.handle(channels.listPluginConfigurations, (): RegistryIdentity[] => configurations.identities());
  ipcMain.handle(channels.getPluginConfiguration, (_event, id: unknown) => configuration(id).snapshot());
  ipcMain.handle(channels.savePluginConfiguration, (_event, id: unknown, value: unknown) =>
    configuration(id).save(value)
  );
  ipcMain.handle(channels.resetPluginConfiguration, (_event, id: unknown) => configuration(id).reset());
}
