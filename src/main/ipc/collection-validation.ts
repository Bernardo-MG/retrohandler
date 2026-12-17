import { isRomTarget } from '../../contracts/library';
import { isSystemId } from '../../contracts/system-id';
import { isIntegerInRange, isOneOf, isRecord, isText } from '../../contracts/validation';
import {
  ARTWORK_TYPES,
  METADATA_FIELDS,
  type ArtworkType,
  type MetadataField,
  type MetadataPatch
} from '../../contracts/collection-metadata';
import type { CollectionBrowseQuery } from '../../contracts/collection-library';
import type { CoverLookup, CoverSearch } from '../../contracts/plugins/artwork';
import type { CollectionEnrichmentRequest } from '../../contracts/collection-api';
import { isJobId, parseRegistryId } from './validation';

const MAX_BATCH = 250_000;

export function parseCollectionRomId(value: unknown): string {
  const target = { romId: value };
  if (!isRomTarget(target)) {
    throw new Error('Invalid collection ROM ID.');
  }
  return target.romId;
}

export function parseCollectionRomIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > MAX_BATCH) {
    throw new Error('Invalid collection ROM selection.');
  }
  return [...new Set(Array.from(value, parseCollectionRomId))];
}

export function parseCollectionId(value: unknown): number {
  if (!isIntegerInRange(value, 1, Number.MAX_SAFE_INTEGER)) {
    throw new Error('Invalid collection record ID.');
  }
  return value;
}

export function parseCollectionTitle(value: unknown): string {
  if (!isText(value, 1024) || !value.trim() || value.includes('\0')) {
    throw new Error('Invalid collection title.');
  }
  return value;
}

export function parseCollectionSystem(value: unknown): string {
  if (!isSystemId(value)) {
    throw new Error('Invalid system ID.');
  }
  return value;
}

export function parseCollectionJob(value: unknown): string {
  if (!isJobId(value)) {
    throw new Error('Invalid collection job ID.');
  }
  return value;
}

/** The collection reader owns filter and page validation, including semantic status values. */
export function parseCollectionQuery(value: unknown): CollectionBrowseQuery {
  if (!isRecord(value)) {
    throw new Error('Invalid collection query.');
  }
  return value as unknown as CollectionBrowseQuery;
}

function isMetadataText(value: unknown, limit: number): value is string {
  return isText(value, limit) && !value.includes('\0');
}

export function parseCollectionMetadataPatch(value: unknown): MetadataPatch {
  if (!isRecord(value)) {
    throw new Error('Invalid collection metadata.');
  }
  for (const [field, input] of Object.entries(value)) {
    if (!isOneOf(field, METADATA_FIELDS) || !validMetadataValue(field, input)) {
      throw new Error(`Invalid collection metadata field: ${field}.`);
    }
  }
  return value as MetadataPatch;
}

function validMetadataValue(field: MetadataField, input: unknown): boolean {
  switch (field) {
    case 'title':
      return isMetadataText(input, 1024) && !!input.trim();
    case 'version':
    case 'releaseDate':
      return input === null || isMetadataText(input, 256);
    case 'description':
      return input === null || isMetadataText(input, 65_536);
    case 'maxPlayers':
      return input === null || isIntegerInRange(input, 1, Number.MAX_SAFE_INTEGER);
    default:
      return (
        Array.isArray(input) &&
        input.length <= 1000 &&
        Array.from(input).every((item) => isMetadataText(item, 1024))
      );
  }
}

export function parseCollectionMetadataFields(value: unknown): MetadataField[] {
  if (
    !Array.isArray(value) ||
    value.length > METADATA_FIELDS.length ||
    !Array.from(value).every((field) => isOneOf(field, METADATA_FIELDS))
  ) {
    throw new Error('Invalid metadata field selection.');
  }
  return [...new Set<MetadataField>(value)];
}

export function parseArtworkType(value: unknown): ArtworkType {
  if (!isOneOf(value, ARTWORK_TYPES)) {
    throw new Error('Invalid artwork type.');
  }
  return value;
}

export function parseCollectionArtworkLookup(value: unknown): CoverLookup & { type: ArtworkType } {
  if (
    !isRecord(value) ||
    !isSystemId(value.system) ||
    !isMetadataText(value.title, 200) ||
    !value.title.trim() ||
    (value.region !== undefined && !isMetadataText(value.region, 200)) ||
    (value.revision !== undefined && !isMetadataText(value.revision, 80))
  ) {
    throw new Error('Invalid artwork lookup.');
  }
  return {
    system: value.system,
    title: value.title,
    region: value.region,
    revision: value.revision,
    type: parseArtworkType(value.type)
  };
}

export function parseCollectionArtworkSearch(value: unknown): CoverSearch & { type: ArtworkType } {
  if (
    !isRecord(value) ||
    !isSystemId(value.system) ||
    !isMetadataText(value.query, 120) ||
    !value.query.trim() ||
    (value.region !== undefined && !isMetadataText(value.region, 200))
  ) {
    throw new Error('Invalid artwork search.');
  }
  return {
    system: value.system,
    query: value.query,
    region: value.region,
    type: parseArtworkType(value.type)
  };
}

export function parseCollectionEnrichment(value: unknown): CollectionEnrichmentRequest {
  if (!isRecord(value) || (value.systemId !== null && !isSystemId(value.systemId))) {
    throw new Error('Invalid collection enrichment request.');
  }
  const metadataProviderId =
    value.metadataProviderId === undefined ? undefined : parseRegistryId(value.metadataProviderId);
  const artworkProviderId =
    value.artworkProviderId === undefined ? undefined : parseRegistryId(value.artworkProviderId);
  if (!metadataProviderId && !artworkProviderId) {
    throw new Error('Select at least one enrichment provider.');
  }
  let artworkTypes: ArtworkType[] | undefined;
  if (value.artworkTypes !== undefined) {
    if (
      !artworkProviderId ||
      !Array.isArray(value.artworkTypes) ||
      !value.artworkTypes.length ||
      value.artworkTypes.length > ARTWORK_TYPES.length
    ) {
      throw new Error('Invalid enrichment artwork types.');
    }
    artworkTypes = [...new Set(Array.from(value.artworkTypes, parseArtworkType))];
  }
  return { systemId: value.systemId, metadataProviderId, artworkProviderId, artworkTypes };
}
