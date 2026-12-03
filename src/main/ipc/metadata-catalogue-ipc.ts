import type { Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import type { MetadataCatalogueProviderInfo } from '../../contracts/plugins/metadata-catalogue';
import type { RegistryView } from '../components/registry';
import type { CatalogueOperationControl, MetadataCatalogueProvider } from '../metadata';
import { throwIfCancelled } from '../utils/cancellation';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isJobId, parseRegistryId } from './validation';

export function registerMetadataCatalogueIpc(
  providers: RegistryView<MetadataCatalogueProvider>,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>
): void {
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
    work: (provider: MetadataCatalogueProvider, control: CatalogueOperationControl) => Promise<T>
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
      const provider = providers.require(id, `Unknown metadata catalogue provider: ${id}.`);
      active.add(id);
      try {
        throwIfCancelled(signal);
        return await work(provider, {
          signal,
          reportProgress: (message) =>
            sendProgress(sender, channels.onMetadataCatalogueProgress, { jobId, message })
        });
      } finally {
        active.delete(id);
      }
    });
  }

  ipcMain.handle(channels.listMetadataCatalogueProviders, (): MetadataCatalogueProviderInfo[] =>
    providers.list().map(({ id, name, downloadInfo, importInfo }) => ({
      id,
      name,
      download: { ...downloadInfo },
      import: { ...importInfo }
    }))
  );
  ipcMain.handle(channels.downloadMetadataCatalogue, (event, id: unknown, jobId: unknown) =>
    run(event, id, jobId, (provider, control) => provider.download(control))
  );
  ipcMain.handle(channels.importMetadataCatalogue, (event, id: unknown, jobId: unknown) =>
    run(event, id, jobId, async (provider, control) => {
      const { name, extensions } = provider.fileFormat;
      const selection = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name, extensions: [...extensions] }]
      });
      throwIfCancelled(control.signal);
      if (selection.canceled || selection.filePaths.length === 0) {
        return null;
      }
      const file = selection.filePaths[0];
      if (typeof file !== 'string' || !file.trim() || file.includes('\0')) {
        throw new Error('A valid catalogue input file is required.');
      }
      return provider.importFile(file, control);
    })
  );
  ipcMain.handle(channels.cancelMetadataCatalogueUpdate, (event, jobId: unknown) =>
    jobs.cancel(event.sender.id, jobId)
  );
}
