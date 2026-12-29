import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { RegistryIdentity } from '../../contracts/registry-identity';
import type { RegistryView } from '../components/registry';
import type { MetadataCatalogueManager } from '../plugins/capabilities';
import { throwIfCancelled } from '../components/cancellation';
import { RendererJobs, sendProgress } from '../ipc/renderer-jobs';
import { isJobId, parseRegistryId } from '../ipc/validation';

export function registerMetadataCatalogueIpc(
  providers: RegistryView<MetadataCatalogueManager>,
  ipcMain: Pick<IpcMain, 'handle'>,
  shutdown: AbortSignal,
  confirmClear: (name: string) => Promise<boolean>
): void {
  const jobs = new RendererJobs(
    {
      busy: 'A metadata catalogue update is already running.',
      destroyed: 'Metadata catalogue sender is no longer available.'
    },
    shutdown
  );
  const active = new Set<string>();

  ipcMain.handle(
    channels.refreshMetadataCatalogue,
    (event: IpcMainInvokeEvent, rawId: unknown, jobId: unknown) => {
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
          return await provider.refreshCatalogue({
            signal,
            reportProgress: (progress) =>
              sendProgress(sender, channels.onMetadataCatalogueProgress, { jobId, progress })
          });
        } finally {
          active.delete(id);
        }
      });
    }
  );

  ipcMain.handle(channels.clearMetadataCatalogue, async (event: IpcMainInvokeEvent, rawId: unknown) => {
    const id = parseRegistryId(rawId);
    const provider = providers.require(id, `Unknown metadata catalogue provider: ${id}.`);
    if (!provider.clearCatalogue) {
      throw new Error('This provider does not support catalogue cleanup.');
    }
    if (active.has(id)) {
      throw new Error('A metadata catalogue operation is already running.');
    }
    active.add(id);
    try {
      if (!(await confirmClear(provider.name))) {
        return false;
      }
      throwIfCancelled(shutdown);
      if (event.sender.isDestroyed()) {
        throw new Error('Metadata catalogue sender is no longer available.');
      }
      return provider.clearCatalogue();
    } finally {
      active.delete(id);
    }
  });

  ipcMain.handle(channels.getMetadataCatalogueStatus, (_event: IpcMainInvokeEvent, rawId: unknown) => {
    const id = parseRegistryId(rawId);
    return providers.require(id, `Unknown metadata catalogue provider: ${id}.`).getCatalogueStatus();
  });
  ipcMain.handle(channels.listMetadataCatalogueProviders, (): RegistryIdentity[] => providers.identities());
  ipcMain.handle(channels.cancelMetadataCatalogueUpdate, (event, jobId: unknown) =>
    jobs.cancel(event.sender.id, jobId)
  );
}
