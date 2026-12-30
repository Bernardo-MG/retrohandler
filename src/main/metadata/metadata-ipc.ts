import type { IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import { isSystemId } from '../../domain/model/system-identity';
import type { MetadataSearch } from '../../contracts/plugins/metadata';
import type { RegistryView } from '../components/registry';
import type { MetadataProvider } from '../plugins/capabilities';
import { isText } from '../../contracts/validation';
import { isJobId, parseRegistryId } from '../ipc/validation';
import { RendererJobs, sendProgress } from '../ipc/renderer-jobs';
import { throwIfCancelled } from '../components/cancellation';

function parseMetadataSearch(query: unknown, system: unknown): MetadataSearch {
  if (!isText(query, 120) || !isSystemId(system)) {
    throw new Error('Invalid metadata search.');
  }
  return { query, system };
}

/** Metadata search is independent of the selected persistence model. */
export function registerMetadataProviderIpc(
  metadataProviders: RegistryView<MetadataProvider>,
  ipcMain: Pick<IpcMain, 'handle'>,
  shutdown = new AbortController().signal
): void {
  const jobs = new RendererJobs(
    { busy: 'A metadata search is already running.', destroyed: 'Metadata search sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.cancelMetadataSearch, (event, jobId: unknown) =>
    jobs.cancel(event.sender.id, jobId)
  );
  ipcMain.handle(channels.listMetadataProviders, () => metadataProviders.identities());
  ipcMain.handle(
    channels.searchMetadata,
    async (event, providerId: unknown, query: unknown, system: unknown, jobId?: unknown) => {
      const id = parseRegistryId(providerId);
      const request = parseMetadataSearch(query, system);
      const provider = metadataProviders.require(id, `Unknown metadata provider: ${id}.`);
      if (jobId === undefined) {
        await provider.prepareSearch?.(shutdown);
        return provider.search(request);
      }
      if (!isJobId(jobId)) {
        throw new Error('Invalid metadata search job ID.');
      }
      return jobs.run(event.sender, jobId, async (signal) => {
        await provider.prepareSearch?.(
          signal,
          (progress) => sendProgress(event.sender, channels.onMetadataSearchProgress, { jobId, progress }),
          shutdown
        );
        throwIfCancelled(signal);
        sendProgress(event.sender, channels.onMetadataSearchProgress, {
          jobId,
          progress: { message: 'Searching metadata…', processed: 0, total: null }
        });
        const results = await provider.search(request);
        throwIfCancelled(signal);
        return results;
      });
    }
  );
}
