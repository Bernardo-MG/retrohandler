import type { PluginConfigurationApi } from '../../contracts/plugins/configuration';
import type { IpcClient } from '../ipc/ipc-client';

export function createPluginsApi(client: IpcClient): PluginConfigurationApi {
  return {
    listPluginConfigurations: () => client.invoke('listPluginConfigurations'),
    getPluginConfiguration: (id) => client.invoke('getPluginConfiguration', id),
    savePluginConfiguration: (id, value) => client.invoke('savePluginConfiguration', id, value),
    resetPluginConfiguration: (id) => client.invoke('resetPluginConfiguration', id)
  };
}
