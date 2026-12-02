import { dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import type { PluginManagementService } from '../plugins/plugin-management-service';
import type { PluginActionService } from '../plugins/plugin-action-service';
import { throwIfCancelled } from '../utils/cancellation';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isJobId, parseRegistryId } from './validation';

export function registerPluginsIpc(service: PluginManagementService, actions: PluginActionService): void {
  const jobs = new RendererJobs({
    busy: 'A plugin action is already running.',
    destroyed: 'Plugin action sender is no longer available.'
  });

  const activePlugins = new Set<string>();

  function run(event: IpcMainInvokeEvent, plugin: unknown, action: unknown, jobId: unknown) {
    const pluginId = parseRegistryId(plugin);
    const actionId = parseRegistryId(action);
    if (!isJobId(jobId)) {
      throw new Error('Invalid plugin action job ID.');
    }
    const sender = event.sender;
    return jobs.run(sender, jobId, async (signal) => {
      if (activePlugins.has(pluginId)) {
        throw new Error('A plugin action is already running.');
      }
      activePlugins.add(pluginId);
      try {
        const format = actions.requiredFileFormat(pluginId, actionId);
        let file: string | undefined;
        if (format) {
          const selection = await dialog.showOpenDialog({ properties: ['openFile'], filters: [format] });
          throwIfCancelled(signal);
          file = selection.canceled ? undefined : selection.filePaths[0];
          if (!file) {
            return null;
          }
        }
        return await actions.run(
          pluginId,
          actionId,
          {
            signal,
            reportProgress: (message) =>
              sendProgress(sender, channels.onPluginActionProgress, { jobId, message })
          },
          file
        );
      } finally {
        activePlugins.delete(pluginId);
      }
    });
  }

  ipcMain.handle(channels.runPluginAction, run);
  ipcMain.handle(channels.cancelPluginAction, (event, jobId: unknown) => jobs.cancel(event.sender.id, jobId));
  ipcMain.handle(channels.listPlugins, () => service.list());
  ipcMain.handle(channels.listExporters, () => service.listExporters());
  ipcMain.handle(channels.listMetadataProviders, () => service.listMetadataProviders());
  ipcMain.handle(channels.listArtworkProviders, () => service.listArtworkProviders());
  ipcMain.handle(channels.getPluginConfiguration, (_event, id: unknown) =>
    service.getConfiguration(parseRegistryId(id))
  );
  ipcMain.handle(channels.savePluginConfiguration, (_event, id: unknown, value: unknown) =>
    service.saveConfiguration(parseRegistryId(id), value)
  );
  ipcMain.handle(channels.resetPluginConfiguration, (_event, id: unknown) =>
    service.resetConfiguration(parseRegistryId(id))
  );
}
