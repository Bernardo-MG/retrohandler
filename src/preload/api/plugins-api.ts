import type { PluginApi } from '../../contracts/plugins/contracts';
import type { IpcClient } from '../ipc/ipc-client';

export function createPluginsApi(client: IpcClient): PluginApi {
  return {
    listPlugins: () => client.invoke('listPlugins'),
    runPluginAction: (pluginId, actionId, jobId) =>
      client.invoke('runPluginAction', pluginId, actionId, jobId),
    cancelPluginAction: (jobId) => client.invoke('cancelPluginAction', jobId),
    onPluginActionProgress: (listener) => client.subscribe('onPluginActionProgress', listener),
    getPluginConfiguration: (id) => client.invoke('getPluginConfiguration', id),
    savePluginConfiguration: (id, value) => client.invoke('savePluginConfiguration', id, value),
    resetPluginConfiguration: (id) => client.invoke('resetPluginConfiguration', id)
  };
}
