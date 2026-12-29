import type { PluginConfigurationApi } from '../../contracts/plugins/configuration';
import type { PluginDiscoveryApi } from '../../contracts/plugins/plugin-info';
import type { IpcClient } from '../ipc/ipc-client';

export function createPluginsApi(client: IpcClient): PluginConfigurationApi & PluginDiscoveryApi {
  return {
    listPlugins: () => client.invoke('listPlugins'),
    listPluginConfigurations: () => client.invoke('listPluginConfigurations'),
    getPluginConfiguration: (id) => client.invoke('getPluginConfiguration', id),
    savePluginConfiguration: (id, value) => client.invoke('savePluginConfiguration', id, value),
    resetPluginConfiguration: (id) => client.invoke('resetPluginConfiguration', id)
  };
}
