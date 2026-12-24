import type { IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { RomMetadataDetails } from '../../contracts/rom-metadata';
import type { MetadataPatch } from '../../domain/services/metadata-update-data';
import type { ReferenceCatalogues } from '../../domain/model/reference-catalogues';
import type { RegistryView } from '../components/registry';
import { isImageId } from '../components/images';
import type { ArtworkProvider, MetadataCatalogueManager, MetadataProvider } from '../plugins/capabilities';
import type {
  RomArtworkService,
  RomMetadataEnrichment,
  RomMetadataService,
  LibraryOperations
} from '../services/library';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { parseRegistryId } from './validation';
import {
  parseArtworkType,
  parseArtworkLookup,
  parseArtworkSearch,
  parseRomEnrichment,
  parseJobId,
  parseRomMetadataFields,
  parseRomMetadataPatch,
  parseRomId
} from './library-validation';

interface RomMetadataIpcDependencies {
  metadata: {
    find(romId: string): RomMetadataDetails | null;
    referenceCatalogues(): ReferenceCatalogues;
    update(romId: string, patch: MetadataPatch): RomMetadataDetails;
  };
  metadataService: Pick<RomMetadataService, 'applyCandidate'>;
  artwork: Pick<RomArtworkService, 'list' | 'assign' | 'remove' | 'lookup' | 'search'>;
  enrichment: Pick<RomMetadataEnrichment, 'run'>;
  metadataProviders: RegistryView<MetadataProvider>;
  artworkProviders: RegistryView<ArtworkProvider>;
  catalogues: RegistryView<MetadataCatalogueManager>;
}

export function registerRomMetadataIpc(
  {
    metadata,
    metadataService,
    artwork,
    enrichment,
    metadataProviders,
    artworkProviders,
    catalogues
  }: RomMetadataIpcDependencies,
  ipcMain: Pick<IpcMain, 'handle'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  const jobs = new RendererJobs(
    { busy: 'ROM enrichment is running.', destroyed: 'Enrichment sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.getRomMetadata, (_event, romId: unknown) => metadata.find(parseRomId(romId)));
  ipcMain.handle(channels.getReferenceCatalogues, () => metadata.referenceCatalogues());
  ipcMain.handle(channels.updateRomMetadata, (_event, romId: unknown, raw: unknown) => {
    operations.assertIdle();
    return metadata.update(parseRomId(romId), parseRomMetadataPatch(raw));
  });
  ipcMain.handle(
    channels.applyRomMetadata,
    (_event, providerId: unknown, rawRomId: unknown, candidateId: unknown, rawFields: unknown) => {
      const provider = metadataProviders.require(parseRegistryId(providerId));
      const romId = parseRomId(rawRomId);
      const fields = parseRomMetadataFields(rawFields);
      if (typeof candidateId !== 'string') {
        throw new Error('Invalid metadata candidate.');
      }
      return operations.run('Apply ROM metadata', () =>
        metadataService.applyCandidate(romId, provider, candidateId, fields, 'replace', shutdown)
      );
    }
  );
  ipcMain.handle(channels.listRomArtworks, (_event, romId: unknown) => artwork.list(parseRomId(romId)));
  ipcMain.handle(channels.listArtworkProviders, () =>
    artworkProviders
      .list()
      .map(({ id, name, artworkTypes }) => ({ id, name, artworkTypes: artworkTypes ?? [] }))
  );
  ipcMain.handle(channels.findRomArtwork, (_event, providerId: unknown, raw: unknown) =>
    artwork.lookup(artworkProviders.require(parseRegistryId(providerId)), parseArtworkLookup(raw), shutdown)
  );
  ipcMain.handle(channels.searchRomArtwork, (_event, providerId: unknown, raw: unknown) =>
    artwork.search(artworkProviders.require(parseRegistryId(providerId)), parseArtworkSearch(raw))
  );
  ipcMain.handle(
    channels.assignRomArtwork,
    (_event, rawRomId: unknown, rawType: unknown, filename: unknown) => {
      const romId = parseRomId(rawRomId);
      const type = parseArtworkType(rawType);
      if (!isImageId(filename)) {
        throw new Error('Invalid artwork filename.');
      }
      return operations.run('Assign ROM artwork', () =>
        artwork.assign(romId, type, filename, 'replace', shutdown)
      );
    }
  );
  ipcMain.handle(channels.removeRomArtwork, (_event, romId: unknown, type: unknown) => {
    operations.assertIdle();
    return artwork.remove(parseRomId(romId), parseArtworkType(type));
  });
  ipcMain.handle(channels.enrichRomMetadata, (event, raw: unknown, rawJob: unknown) => {
    const request = parseRomEnrichment(raw);
    const jobId = parseJobId(rawJob);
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
    return operations.run('ROM enrichment', () =>
      jobs.run(event.sender, jobId, async (signal) => {
        const catalogue = provider ? catalogues.get(provider.id) : undefined;
        if (catalogue && (await catalogue.getCatalogueStatus()) !== 'available') {
          throw new Error('Refresh the metadata catalogue before enriching ROM metadata.');
        }
        return enrichment.run(request.systemId, {
          metadata: provider,
          artwork: covers,
          artworkTypes: request.artworkTypes,
          signal,
          onProgress: (progress) =>
            sendProgress(event.sender, channels.onRomEnrichmentProgress, { jobId, progress })
        });
      })
    );
  });
  ipcMain.handle(channels.cancelRomEnrichment, (event, job: unknown) => jobs.cancel(event.sender.id, job));
}
