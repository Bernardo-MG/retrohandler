import type { RomEntryPointData } from '../../domain/model/rom-entry-point';
import type { RomDiskData } from '../../domain/model/rom-disk';
import { romRelativePath } from '../../domain/model/rom-relative-path';
import { isRomId } from '../../domain/model/rom-identity';
import { isSystemId } from '../../domain/model/system-identity';
import { isIntegerInRange, isOneOf, isRecord, isText } from '../../contracts/validation';
import { ARTWORK_TYPES, type ArtworkType } from '../../contracts/metadata/rom-metadata';
import {
  METADATA_FIELDS,
  type MetadataField,
  type MetadataPatch
} from '../../domain/services/metadata-update-data';
import type { LibraryBrowseQuery } from '../../contracts/library/library-browse';
import type { CoverLookup, CoverSearch } from '../../contracts/plugins/artwork';
import type { RomEnrichmentRequest } from '../../contracts/library/library-api';
import { isJobId, parseRegistryId } from '../ipc/validation';

const MAX_BATCH = 250_000;

export function parseRomId(value: unknown): string {
  if (!isRomId(value)) {
    throw new Error('Invalid ROM ID.');
  }
  return value;
}

export function parseRomIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > MAX_BATCH) {
    throw new Error('Invalid ROM selection.');
  }
  return [...new Set(Array.from(value, parseRomId))];
}

export function parseRecordId(value: unknown): number {
  if (!isIntegerInRange(value, 1, Number.MAX_SAFE_INTEGER)) {
    throw new Error('Invalid record ID.');
  }
  return value;
}

export function parseGameTitle(value: unknown): string {
  if (!isText(value, 1024) || !value.trim() || value.includes('\0')) {
    throw new Error('Invalid game title.');
  }
  return value;
}

export function parseSystemId(value: unknown): string {
  if (!isSystemId(value)) {
    throw new Error('Invalid system ID.');
  }
  return value;
}

export function parseJobId(value: unknown): string {
  if (!isJobId(value)) {
    throw new Error('Invalid library job ID.');
  }
  return value;
}

/** The library reader owns filter and page validation, including semantic status values. */
export function parseLibraryQuery(value: unknown): LibraryBrowseQuery {
  if (!isRecord(value)) {
    throw new Error('Invalid library query.');
  }
  return value as unknown as LibraryBrowseQuery;
}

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

export function parseArtworkLookup(value: unknown): CoverLookup & { type: ArtworkType } {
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

function launchPath(value: unknown): string {
  if (!isText(value, 4096)) {
    throw new Error('Invalid launch path.');
  }
  return romRelativePath(value);
}

function launchLabel(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (!isText(value, 1024) || /[\0\r\n]/.test(value)) {
    throw new Error('Invalid launch label.');
  }
  return value.trim() || null;
}

function launchNumber(value: unknown): number | null {
  if (value === null) {
    return null;
  }
  return parseRecordId(value);
}

export function parseEntryPoints(value: unknown): Omit<RomEntryPointData, 'id' | 'romId'>[] {
  if (!Array.isArray(value) || value.length > 1000) {
    throw new Error('Invalid entry points.');
  }
  return Array.from(value, (item) => {
    if (!isRecord(item)) {
      throw new Error('Invalid entry point.');
    }
    return { relativePath: launchPath(item.relativePath), label: launchLabel(item.label) };
  });
}

export function parseDisks(value: unknown): Omit<RomDiskData, 'id' | 'romId'>[] {
  if (!Array.isArray(value) || value.length > 1000) {
    throw new Error('Invalid disks.');
  }
  return Array.from(value, (item) => {
    if (!isRecord(item)) {
      throw new Error('Invalid disk.');
    }
    return {
      relativePath: launchPath(item.relativePath),
      label: launchLabel(item.label),
      number: launchNumber(item.number),
      side: launchLabel(item.side),
      order: launchNumber(item.order)
    };
  });
}
