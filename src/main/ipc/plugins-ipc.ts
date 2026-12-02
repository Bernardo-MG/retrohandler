import { dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import type { RegistryView } from '../components/registry';
import type { PluginConfiguration } from '../plugins/plugin-configuration';
import { listPluginConfigurations, requirePluginConfiguration } from '../plugins/plugin-configuration-access';
import type { PluginActionService } from '../plugins/plugin-action-service';
import { throwIfCancelled } from '../utils/cancellation';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isJobId, parseRegistryId } from './validation';

export function registerPluginActionsIpc(actions: PluginActionService): void {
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
}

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
