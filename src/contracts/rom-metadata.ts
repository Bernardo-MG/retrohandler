import type { RomArtworkData } from '../domain/model/rom-artwork';
import type { MetadataUpdateMode, RomMetadataData } from '../domain/model/rom-metadata';
import type { RomData } from '../domain/model/rom';
import type { Genre } from '../domain/model/genre';
import type { Region } from '../domain/model/region';
import type { Language } from '../domain/model/language';

export type { RomArtworkData, ArtworkType } from '../domain/model/rom-artwork';
export { ARTWORK_TYPES } from '../domain/model/rom-artwork';
export type { MetadataUpdateMode } from '../domain/model/rom-metadata';

export interface ReferenceCatalogues {
  genres: readonly Genre[];
  regions: readonly Region[];
  languages: readonly Language[];
}

/** Editable metadata projection, including ROM properties and reference codes/names. */
export interface RomMetadataFields extends RomMetadataData, Pick<RomData, 'title' | 'version'> {
  genres: readonly string[];
  regions: readonly string[];
  languages: readonly string[];
  developers: readonly string[];
  publishers: readonly string[];
}

export const METADATA_FIELDS = [
  'title',
  'version',
  'description',
  'releaseDate',
  'maxPlayers',
  'genres',
  'regions',
  'languages',
  'developers',
  'publishers'
] as const satisfies readonly (keyof RomMetadataFields)[];

export type MetadataField = (typeof METADATA_FIELDS)[number];

export type MetadataPatch = Partial<RomMetadataFields>;

export interface RomMetadataDetails extends RomMetadataFields {
  romId: string;
  systemId: string;
  entryName: string;
}

export interface ArtworkCandidate extends RomArtworkData {
  title: string;
}

export function validateMetadataUpdate(patch: MetadataPatch, mode: MetadataUpdateMode): void {
  if (mode !== 'replace' && mode !== 'fill-missing') {
    throw new Error('Invalid metadata update mode.');
  }
  if (Object.keys(patch).some((field) => !METADATA_FIELDS.some((allowed) => allowed === field))) {
    throw new Error('Unknown metadata field.');
  }
}
