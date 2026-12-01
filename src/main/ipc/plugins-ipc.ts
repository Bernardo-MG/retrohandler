import { dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import type { PluginManagementService } from '../plugins/plugin-management-service';
import type { PluginActionService } from '../plugins/plugin-action-service';
import { throwIfCancelled } from '../utils/cancellation';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isJobId, parseCapabilityId } from './validation';

export function registerPluginsIpc(service: PluginManagementService, actions: PluginActionService): void {
  const jobs = new RendererJobs({
    busy: 'A plugin action is already running.',
    destroyed: 'Plugin action sender is no longer available.'
  });

  function run(event: IpcMainInvokeEvent, plugin: unknown, action: unknown, jobId: unknown) {
    const pluginId = parseCapabilityId(plugin);
    const actionId = parseCapabilityId(action);
    if (!isJobId(jobId)) {
      throw new Error('Invalid plugin action job ID.');
    }
    const sender = event.sender;
    return jobs.run(sender, jobId, (signal) =>
      actions.run(pluginId, actionId, {
        signal,
        reportProgress: (message) =>
          sendProgress(sender, channels.onPluginActionProgress, { jobId, message }),
        selectFile: async (filter) => {
          throwIfCancelled(signal);
          const selection = await dialog.showOpenDialog({ properties: ['openFile'], filters: [filter] });
          throwIfCancelled(signal);
          return selection.canceled ? null : (selection.filePaths[0] ?? null);
        }
      })
    );
  }

  ipcMain.handle(channels.runPluginAction, run);
  ipcMain.handle(channels.cancelPluginAction, (event, jobId: unknown) => jobs.cancel(event.sender.id, jobId));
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
