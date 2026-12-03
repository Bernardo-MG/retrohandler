import type { IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { GameMetadata, GameMetadataInput } from '../../contracts/metadata';
import type { RomTarget } from '../../contracts/library';
import type { MetadataSearch } from '../../contracts/plugins/metadata';
import type { CoverLookup, CoverSearch } from '../../contracts/plugins/artwork';
import { isRegistryId, type RegistryView } from '../components/registry';
import { isProviderRecordId } from '../components/validation/provider-record-id';
import type { ArtworkProvider, MetadataProvider } from '../plugins/capabilities';
import { isRecord, isText, parseRegistryId } from './validation';

type MetadataIpcDependencies = {
  metadataProviders: RegistryView<MetadataProvider>;
  repository: {
    saveMetadata(source: string, relativePath: string, input: GameMetadataInput): GameMetadata;
  };
  artwork: RegistryView<ArtworkProvider>;
};

function isPathText(value: unknown): value is string {
  return isText(value, 4096) && value.length > 0 && !value.includes('\0');
}

function parseTarget(value: unknown): RomTarget {
  if (!isRecord(value)) {
    throw new Error('Invalid metadata target.');
  }
  const entry = value;
  if (!isPathText(entry.source) || !isPathText(entry.relativePath)) {
    throw new Error('Invalid metadata target.');
  }
  return { source: entry.source, relativePath: entry.relativePath };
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
  if (!isText(value, 120) || !value.trim()) {
    throw new Error('Invalid system override.');
  }
}

function parseMetadataSearch(query: unknown, system: unknown): MetadataSearch {
  if (!isText(query, 120) || !isText(system, 120)) {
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

function isCoverName(value: unknown): value is string {
  return isText(value, 200);
}

function parseCoverLookup(system: unknown, names: unknown): CoverLookup {
  if (!isText(system, 120) || !Array.isArray(names) || names.length > 3 || !names.every(isCoverName)) {
    throw new Error('Invalid artwork search.');
  }
  return { system, names };
}

function parseCoverSearch(system: unknown, query: unknown, region: unknown): CoverSearch {
  if (!isText(system, 120) || !isText(query, 120) || (region !== undefined && !isText(region, 200))) {
    throw new Error('Invalid cover search.');
  }
  return { system, query, region };
}

export function registerMetadataIpc(
  { metadataProviders, repository, artwork }: MetadataIpcDependencies,
  ipcMain: Pick<IpcMain, 'handle'>
): void {
  function artworkProvider(value: unknown): ArtworkProvider {
    const id = parseRegistryId(value);
    return artwork.require(id, `Unknown artwork provider: ${id}.`);
  }

  ipcMain.handle(channels.searchMetadata, (_event, providerId: unknown, query: unknown, system: unknown) => {
    const id = parseRegistryId(providerId);
    const request = parseMetadataSearch(query, system);
    return metadataProviders.require(id, `Unknown metadata provider: ${id}.`).search(request);
  });
  ipcMain.handle(
    channels.applyMetadataCandidate,
    async (_event, rawProviderId: unknown, input: unknown, rawId: unknown) => {
      const providerId = parseRegistryId(rawProviderId);
      const target = parseTarget(input);
      const id = parseCandidateId(rawId);
      const provider = metadataProviders.require(providerId, `Unknown metadata provider: ${providerId}.`);
      const candidate = await provider.getCandidate(id);
      if (!candidate) {
        throw new Error('Metadata candidate was not found.');
      }
      // Provider metadata must not replace the user's local artwork or system assignment.
      return repository.saveMetadata(target.source, target.relativePath, {
        ...candidate,
        provider: provider.id,
        providerId: id,
        artworkId: undefined,
        systemOverride: undefined
      });
    }
  );
  ipcMain.handle(channels.findArtwork, (_event, providerId: unknown, system: unknown, names: unknown) =>
    artworkProvider(providerId).findCover(parseCoverLookup(system, names))
  );
  ipcMain.handle(
    channels.searchCovers,
    (_event, providerId: unknown, system: unknown, query: unknown, region: unknown) =>
      artworkProvider(providerId).searchCovers(parseCoverSearch(system, query, region))
  );
  ipcMain.handle(channels.metadataSave, (_event, input: unknown, data: unknown) => {
    const target = parseTarget(input);
    return repository.saveMetadata(target.source, target.relativePath, parseFields(data));
  });
}
