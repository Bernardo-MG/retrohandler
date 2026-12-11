import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import { isSystemId } from '../../contracts/system-id';
import { isRecord } from '../../contracts/validation';
import type { RegistryView } from '../components/registry';
import type { MetadataProvider, ArtworkProvider, MetadataCatalogueManager } from '../plugins/capabilities';
import type { CollectionEnrichment, LibraryOperations } from '../services/library';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isJobId, parseRegistryId } from './validation';

export function registerEnrichmentIpc(
  enrichment: CollectionEnrichment,
  providers: RegistryView<MetadataProvider>,
  artwork: RegistryView<ArtworkProvider>,
  catalogues: RegistryView<MetadataCatalogueManager>,
  ipcMain: Pick<IpcMain, 'handle'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  const jobs = new RendererJobs(
    { busy: 'Enrichment is already running.', destroyed: 'Enrichment sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.enrichCollection, (event: IpcMainInvokeEvent, input: unknown, jobId: unknown) => {
    if (!isRecord(input) || (input.systemId !== null && !isSystemId(input.systemId)) || !isJobId(jobId)) {
      throw new Error('Invalid collection enrichment request.');
    }
    const systemId = input.systemId;
    const provider = providers.require(parseRegistryId(input.metadataProviderId));
    const covers = artwork.require(parseRegistryId(input.artworkProviderId));
    return operations.run('Collection enrichment', () =>
      jobs.run(event.sender, jobId, async (signal) => {
        const catalogue = catalogues.get(provider.id);
        if (catalogue && (await catalogue.getCatalogueStatus()) !== 'available') {
          throw new Error('Refresh the metadata catalogue before enriching the collection.');
        }
        return enrichment.run(systemId, provider, covers, signal, (progress) =>
          sendProgress(event.sender, channels.onEnrichmentProgress, { jobId, progress })
        );
      })
    );
  });
  ipcMain.handle(channels.cancelEnrichment, (event, jobId: unknown) =>
    jobs.cancel(event.sender.id, jobId)
  );
}
