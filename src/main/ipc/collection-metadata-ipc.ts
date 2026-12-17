import type { IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type {
  CollectionMetadata,
  MetadataPatch,
  ReferenceCatalogues
} from '../../contracts/collection-metadata';
import type { RegistryView } from '../components/registry';
import { isImageId } from '../components/images';
import type { ArtworkProvider, MetadataCatalogueManager, MetadataProvider } from '../plugins/capabilities';
import type {
  CollectionArtworkService,
  CollectionMetadataEnrichment,
  CollectionMetadataService,
  LibraryOperations
} from '../services/library';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { parseRegistryId } from './validation';
import {
  parseArtworkType,
  parseCollectionArtworkLookup,
  parseCollectionArtworkSearch,
  parseCollectionEnrichment,
  parseCollectionJob,
  parseCollectionMetadataFields,
  parseCollectionMetadataPatch,
  parseCollectionRomId
} from './collection-validation';

interface CollectionMetadataIpcDependencies {
  metadata: {
    find(romId: string): CollectionMetadata | null;
    referenceCatalogues(): ReferenceCatalogues;
    update(romId: string, patch: MetadataPatch): CollectionMetadata;
  };
  metadataService: Pick<CollectionMetadataService, 'applyCandidate'>;
  artwork: Pick<CollectionArtworkService, 'list' | 'assign' | 'remove' | 'lookup' | 'search'>;
  enrichment: Pick<CollectionMetadataEnrichment, 'run'>;
  metadataProviders: RegistryView<MetadataProvider>;
  artworkProviders: RegistryView<ArtworkProvider>;
  catalogues: RegistryView<MetadataCatalogueManager>;
}

export function registerCollectionMetadataIpc(
  {
    metadata,
    metadataService,
    artwork,
    enrichment,
    metadataProviders,
    artworkProviders,
    catalogues
  }: CollectionMetadataIpcDependencies,
  ipcMain: Pick<IpcMain, 'handle'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  const jobs = new RendererJobs(
    { busy: 'Collection enrichment is running.', destroyed: 'Enrichment sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.getCollectionMetadata, (_event, romId: unknown) =>
    metadata.find(parseCollectionRomId(romId))
  );
  ipcMain.handle(channels.getReferenceCatalogues, () => metadata.referenceCatalogues());
  ipcMain.handle(channels.updateCollectionMetadata, (_event, romId: unknown, raw: unknown) => {
    operations.assertIdle();
    return metadata.update(parseCollectionRomId(romId), parseCollectionMetadataPatch(raw));
  });
  ipcMain.handle(
    channels.applyCollectionMetadata,
    (_event, providerId: unknown, rawRomId: unknown, candidateId: unknown, rawFields: unknown) => {
      const provider = metadataProviders.require(parseRegistryId(providerId));
      const romId = parseCollectionRomId(rawRomId);
      const fields = parseCollectionMetadataFields(rawFields);
      if (typeof candidateId !== 'string') {
        throw new Error('Invalid metadata candidate.');
      }
      return operations.run('Apply collection metadata', () =>
        metadataService.applyCandidate(romId, provider, candidateId, fields, 'replace', shutdown)
      );
    }
  );
  ipcMain.handle(channels.listCollectionArtworks, (_event, romId: unknown) =>
    artwork.list(parseCollectionRomId(romId))
  );
  ipcMain.handle(channels.listCollectionArtworkProviders, () =>
    artworkProviders
      .list()
      .map(({ id, name, artworkTypes }) => ({ id, name, artworkTypes: artworkTypes ?? [] }))
  );
  ipcMain.handle(channels.findCollectionArtwork, (_event, providerId: unknown, raw: unknown) =>
    artwork.lookup(
      artworkProviders.require(parseRegistryId(providerId)),
      parseCollectionArtworkLookup(raw),
      shutdown
    )
  );
  ipcMain.handle(channels.searchCollectionArtwork, (_event, providerId: unknown, raw: unknown) =>
    artwork.search(artworkProviders.require(parseRegistryId(providerId)), parseCollectionArtworkSearch(raw))
  );
  ipcMain.handle(
    channels.assignCollectionArtwork,
    (_event, rawRomId: unknown, rawType: unknown, filename: unknown) => {
      const romId = parseCollectionRomId(rawRomId);
      const type = parseArtworkType(rawType);
      if (!isImageId(filename)) {
        throw new Error('Invalid artwork filename.');
      }
      return operations.run('Assign collection artwork', () =>
        artwork.assign(romId, type, filename, 'replace', shutdown)
      );
    }
  );
  ipcMain.handle(channels.removeCollectionArtwork, (_event, romId: unknown, type: unknown) => {
    operations.assertIdle();
    return artwork.remove(parseCollectionRomId(romId), parseArtworkType(type));
  });
  ipcMain.handle(channels.enrichCollectionMetadata, (event, raw: unknown, rawJob: unknown) => {
    const request = parseCollectionEnrichment(raw);
    const jobId = parseCollectionJob(rawJob);
    const provider = request.metadataProviderId
      ? metadataProviders.require(request.metadataProviderId)
      : undefined;
    const covers = request.artworkProviderId
      ? artworkProviders.require(request.artworkProviderId)
      : undefined;
    if (
      covers &&
      (request.artworkTypes ?? (['boxart'] as const)).some((type) => !covers.artworkTypes?.includes(type))
    ) {
      throw new Error('The artwork provider does not support the selected types.');
    }
    return operations.run('Collection enrichment', () =>
      jobs.run(event.sender, jobId, async (signal) => {
        const catalogue = provider ? catalogues.get(provider.id) : undefined;
        if (catalogue && (await catalogue.getCatalogueStatus()) !== 'available') {
          throw new Error('Refresh the metadata catalogue before enriching the collection.');
        }
        return enrichment.run(request.systemId, {
          metadata: provider,
          artwork: covers,
          artworkTypes: request.artworkTypes,
          signal,
          onProgress: (progress) =>
            sendProgress(event.sender, channels.onCollectionEnrichmentProgress, { jobId, progress })
        });
      })
    );
  });
  ipcMain.handle(channels.cancelCollectionEnrichment, (event, job: unknown) =>
    jobs.cancel(event.sender.id, job)
  );
}
