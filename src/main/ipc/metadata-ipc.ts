import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { GameMetadataInput, MetadataTarget } from '../../shared';
import { isRegistryId } from '../components/registry';
import {
  isProviderRecordId,
  type ArtworkService,
  type CoverLookup,
  type CoverSearch,
  type MetadataSearch,
  type MetadataService
} from '../metadata';
import { isRecord, isText, parseRegistryId } from './validation';

type MetadataIpcDependencies = {
  metadata: Pick<MetadataService, 'search' | 'applyCandidate' | 'save'>;
  artwork: Pick<ArtworkService, 'findCover' | 'searchCovers'>;
};

function isPathText(value: unknown): value is string {
  return isText(value, 4096) && value.length > 0 && !value.includes('\0');
}

function parseTarget(value: unknown): MetadataTarget {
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
  for (const name of ['providerId', 'providerSlug', 'artworkId']) {
    if (input[name] !== null && typeof input[name] !== 'string') {
      throw new Error('Invalid metadata fields.');
    }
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

function parseCoverSearch(
  system: unknown,
  query: unknown,
  regionHint: unknown,
  refresh: unknown
): CoverSearch {
  if (
    !isText(system, 120) ||
    !isText(query, 120) ||
    !isText(regionHint, 200) ||
    typeof refresh !== 'boolean'
  ) {
    throw new Error('Invalid cover search.');
  }
  return { system, query, regionHint, refresh };
}

export function registerMetadataIpc({ metadata, artwork }: MetadataIpcDependencies): void {
  ipcMain.handle(channels.searchMetadata, (_event, providerId: unknown, query: unknown, system: unknown) =>
    metadata.search(parseRegistryId(providerId), parseMetadataSearch(query, system))
  );
  ipcMain.handle(
    channels.applyMetadataCandidate,
    (_event, providerId: unknown, input: unknown, id: unknown) =>
      metadata.applyCandidate(parseRegistryId(providerId), parseTarget(input), parseCandidateId(id))
  );
  ipcMain.handle(channels.findArtwork, (_event, providerId: unknown, system: unknown, names: unknown) =>
    artwork.findCover(parseRegistryId(providerId), parseCoverLookup(system, names))
  );
  ipcMain.handle(
    channels.searchCovers,
    (_event, providerId: unknown, system: unknown, query: unknown, regionHint: unknown, refresh: unknown) =>
      artwork.searchCovers(
        parseRegistryId(providerId),
        parseCoverSearch(system, query, regionHint, refresh)
      )
  );
  ipcMain.handle(channels.metadataSave, (_event, input: unknown, data: unknown) =>
    metadata.save(parseTarget(input), parseFields(data))
  );
}
