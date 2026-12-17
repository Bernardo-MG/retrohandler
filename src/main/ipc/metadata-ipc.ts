import type { IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { GameMetadata, GameMetadataInput } from '../../contracts/metadata';
import { isSystemId } from '../../contracts/system-id';
import { isRomTarget, type RomTarget } from '../../contracts/library';
import type { MetadataSearch } from '../../contracts/plugins/metadata';
import type { CoverLookup, CoverSearch } from '../../contracts/plugins/artwork';
import { isRegistryId, type RegistryView } from '../components/registry';
import { isProviderRecordId } from '../components/validation/provider-record-id';
import type { ArtworkProvider, MetadataProvider } from '../plugins/capabilities';
import { isRecord, isText } from '../../contracts/validation';
import { parseRegistryId } from './validation';
import type { LibraryOperations } from '../services/library';

type MetadataIpcDependencies = {
  metadataProviders: RegistryView<MetadataProvider>;
  repository: {
    saveMetadata(romId: string, input: GameMetadataInput): GameMetadata;
  };
  artwork: RegistryView<ArtworkProvider>;
};

function parseTarget(value: unknown): RomTarget {
  if (!isRomTarget(value)) {
    throw new Error('Invalid metadata target.');
  }
  return { romId: value.romId };
}

function parseFields(value: unknown): GameMetadataInput {
  if (!isRecord(value)) {
    throw new Error('Invalid metadata fields.');
  }
  const input = value;
  assertMetadataText(input);
  assertMetadataProvider(input);
  assertSystemOverride(input.systemOverride);
  return input as unknown as GameMetadataInput;
}

function assertMetadataText(input: Record<string, unknown>): void {
  for (const name of ['title', 'description', 'released', 'developer', 'publisher', 'genre']) {
    if (typeof input[name] !== 'string') {
      throw new Error('Invalid metadata fields.');
    }
  }
  for (const name of ['providerId', 'providerSlug']) {
    if (input[name] !== null && typeof input[name] !== 'string') {
      throw new Error('Invalid metadata fields.');
    }
  }
  if (input.artworkId !== undefined && input.artworkId !== null && typeof input.artworkId !== 'string') {
    throw new Error('Invalid metadata fields.');
  }
}

function assertMetadataProvider(input: Record<string, unknown>): void {
  if (!isRegistryId(input.provider)) {
    throw new Error('Invalid provider.');
  }
}

function assertSystemOverride(value: unknown): void {
  if (value === undefined || value === null) {
    return;
  }
  if (!isSystemId(value)) {
    throw new Error('Invalid system override.');
  }
}

function parseMetadataSearch(query: unknown, system: unknown): MetadataSearch {
  if (!isText(query, 120) || !isSystemId(system)) {
    throw new Error('Invalid metadata search.');
  }
  return { query, system };
}

function parseCandidateId(id: unknown): string {
  if (!isProviderRecordId(id)) {
    throw new Error('Invalid metadata candidate.');
  }
  return id;
}

function parseCoverLookup(value: unknown): CoverLookup {
  if (
    !isRecord(value) ||
    !isSystemId(value.system) ||
    !isText(value.title, 200) ||
    !value.title.trim() ||
    (value.region !== undefined && !isText(value.region, 80)) ||
    (value.revision !== undefined && !isText(value.revision, 80))
  ) {
    throw new Error('Invalid artwork search.');
  }
  return { system: value.system, title: value.title, region: value.region, revision: value.revision };
}

function parseCoverSearch(system: unknown, query: unknown, region: unknown): CoverSearch {
  if (!isSystemId(system) || !isText(query, 120) || (region !== undefined && !isText(region, 200))) {
    throw new Error('Invalid cover search.');
  }
  return { system, query, region };
}

/** Metadata search is independent of the selected persistence model. */
export function registerMetadataProviderIpc(
  metadataProviders: RegistryView<MetadataProvider>,
  ipcMain: Pick<IpcMain, 'handle'>
): void {
  ipcMain.handle(channels.listMetadataProviders, () => metadataProviders.identities());
  ipcMain.handle(channels.searchMetadata, (_event, providerId: unknown, query: unknown, system: unknown) => {
    const id = parseRegistryId(providerId);
    const request = parseMetadataSearch(query, system);
    return metadataProviders.require(id, `Unknown metadata provider: ${id}.`).search(request);
  });
}

export function registerMetadataIpc(
  { metadataProviders, repository, artwork }: MetadataIpcDependencies,
  ipcMain: Pick<IpcMain, 'handle'>,
  operations: LibraryOperations
): void {
  function artworkProvider(value: unknown): ArtworkProvider {
    const id = parseRegistryId(value);
    return artwork.require(id, `Unknown artwork provider: ${id}.`);
  }

  registerMetadataProviderIpc(metadataProviders, ipcMain);
  ipcMain.handle(channels.listArtworkProviders, () => artwork.identities());
  ipcMain.handle(
    channels.applyMetadataCandidate,
    async (_event, rawProviderId: unknown, input: unknown, rawId: unknown) => {
      const providerId = parseRegistryId(rawProviderId);
      const target = parseTarget(input);
      const id = parseCandidateId(rawId);
      const provider = metadataProviders.require(providerId, `Unknown metadata provider: ${providerId}.`);
      const candidate = await provider.getMetadata(id);
      if (!candidate) {
        throw new Error('Metadata candidate was not found.');
      }
      operations.assertIdle();
      // Provider metadata must not replace the user's local artwork or system assignment.
      return repository.saveMetadata(target.romId, {
        ...candidate,
        provider: provider.id,
        providerId: id,
        artworkId: undefined,
        systemOverride: undefined
      });
    }
  );
  ipcMain.handle(channels.findArtwork, (_event, providerId: unknown, query: unknown) =>
    artworkProvider(providerId).getCover(parseCoverLookup(query))
  );
  ipcMain.handle(
    channels.searchCovers,
    (_event, providerId: unknown, system: unknown, query: unknown, region: unknown) =>
      artworkProvider(providerId).search(parseCoverSearch(system, query, region))
  );
  ipcMain.handle(channels.metadataSave, (_event, input: unknown, data: unknown) => {
    const target = parseTarget(input);
    operations.assertIdle();
    return repository.saveMetadata(target.romId, parseFields(data));
  });
}
