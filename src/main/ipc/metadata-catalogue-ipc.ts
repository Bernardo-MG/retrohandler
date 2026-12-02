import { dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import type { CatalogueOperationControl, MetadataCatalogueService } from '../metadata';
import { throwIfCancelled } from '../utils/cancellation';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isJobId, parseRegistryId } from './validation';

export function registerMetadataCatalogueIpc(service: MetadataCatalogueService): void {
  const jobs = new RendererJobs({
    busy: 'A metadata catalogue update is already running.',
    destroyed: 'Metadata catalogue sender is no longer available.'
  });
  // Reserve the provider while the native file chooser is open, as well as during execution.
  const active = new Set<string>();

  function run<T>(
    event: IpcMainInvokeEvent,
    rawId: unknown,
    jobId: unknown,
    work: (id: string, control: CatalogueOperationControl) => Promise<T>
  ): Promise<T> {
    const id = parseRegistryId(rawId);
    if (!isJobId(jobId)) {
      throw new Error('Invalid metadata catalogue job ID.');
    }
    const sender = event.sender;
    return jobs.run(sender, jobId, async (signal) => {
      if (active.has(id)) {
        throw new Error('A metadata catalogue update is already running.');
      }
      active.add(id);
      try {
        return await work(id, {
          signal,
          reportProgress: (message) =>
            sendProgress(sender, channels.onMetadataCatalogueProgress, { jobId, message })
        });
      } finally {
        active.delete(id);
      }
    });
  }

  ipcMain.handle(channels.listMetadataCatalogueProviders, () => service.list());
  ipcMain.handle(channels.downloadMetadataCatalogue, (event, id: unknown, jobId: unknown) =>
    run(event, id, jobId, (provider, control) => service.download(provider, control))
  );
  ipcMain.handle(channels.importMetadataCatalogue, (event, id: unknown, jobId: unknown) =>
    run(event, id, jobId, async (provider, control) => {
      const format = service.fileFormat(provider);
      const selection = await dialog.showOpenDialog({ properties: ['openFile'], filters: [format] });
      throwIfCancelled(control.signal);
      const file = selection.canceled ? undefined : selection.filePaths[0];
      return file ? service.importFile(provider, file, control) : null;
    })
  );
  ipcMain.handle(channels.cancelMetadataCatalogueUpdate, (event, jobId: unknown) =>
    jobs.cancel(event.sender.id, jobId)
  );
}
