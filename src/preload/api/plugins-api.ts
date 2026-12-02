import type { PluginApi } from '../../contracts/plugins/contracts';
import type { IpcClient } from '../ipc/ipc-client';

export function createPluginsApi(client: IpcClient): PluginApi {
  return {
    listPluginConfigurations: () => client.invoke('listPluginConfigurations'),
    listExporters: () => client.invoke('listExporters'),
    listMetadataProviders: () => client.invoke('listMetadataProviders'),
    listArtworkProviders: () => client.invoke('listArtworkProviders'),
    runPluginAction: (pluginId, actionId, jobId) =>
      client.invoke('runPluginAction', pluginId, actionId, jobId),
    cancelPluginAction: (jobId) => client.invoke('cancelPluginAction', jobId),
    onPluginActionProgress: (listener) => client.subscribe('onPluginActionProgress', listener),
    getPluginConfiguration: (id) => client.invoke('getPluginConfiguration', id),
    savePluginConfiguration: (id, value) => client.invoke('savePluginConfiguration', id, value),
    resetPluginConfiguration: (id) => client.invoke('resetPluginConfiguration', id)
  };
}
