import type { DesktopApi } from '../../shared';
import type { IpcClient } from '../ipc/ipc-client';

type PluginsApi = Pick<
  DesktopApi,
  | 'listPlugins'
  | 'getPluginConfiguration'
  | 'savePluginConfiguration'
  | 'resetPluginConfiguration'
  | 'runPluginAction'
  | 'cancelPluginAction'
  | 'onPluginActionProgress'
>;

export function createPluginsApi(client: IpcClient): PluginsApi {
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
