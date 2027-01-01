import { isSystemId } from '../../domain/model/system-identity';
import { isIntegerInRange, isOneOf, isRecord, isText } from '../../contracts/validation';
import { ARTWORK_TYPES, type ArtworkType } from '../../contracts/metadata/rom-metadata';
import {
  METADATA_FIELDS,
  type MetadataField,
  type MetadataPatch
} from '../../domain/model/metadata-update-data';
import type { CoverSearch } from '../../contracts/plugins/artwork';
import type { RomEnrichmentRequest } from '../../contracts/library/library-api';
import { parseRegistryId } from '../ipc/validation';

function isMetadataText(value: unknown, limit: number): value is string {
  return isText(value, limit) && !value.includes('\0');
}

export function parseRomMetadataPatch(value: unknown): MetadataPatch {
  if (!isRecord(value)) {
    throw new Error('Invalid ROM metadata.');
  }
  for (const [field, input] of Object.entries(value)) {
    if (!isOneOf(field, METADATA_FIELDS) || !validMetadataValue(field, input)) {
      throw new Error(`Invalid ROM metadata field: ${field}.`);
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

export function parseRomMetadataFields(value: unknown): MetadataField[] {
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

export function parseArtworkSearch(value: unknown): CoverSearch & { type: ArtworkType } {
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

export function parseRomEnrichment(value: unknown): RomEnrichmentRequest {
  if (!isRecord(value) || (value.systemId !== null && !isSystemId(value.systemId))) {
    throw new Error('Invalid ROM enrichment request.');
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
