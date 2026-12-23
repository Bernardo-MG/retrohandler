import type { RomArtwork } from '../domain/model/rom-artwork';
import type { RomMetadataData } from '../domain/model/rom-metadata';
import type { RomData } from '../domain/model/rom';
export type { ReferenceValue, ReferenceCatalogues } from '../domain/model/reference-value';
export type { RomArtwork, ArtworkType } from '../domain/model/rom-artwork';
export { ARTWORK_TYPES } from '../domain/model/rom-artwork';
export type { MetadataUpdateMode } from '../domain/model/rom-metadata';

/** Editable metadata projection, including ROM properties and reference codes/names. */
export interface CollectionMetadataFields extends RomMetadataData, Pick<RomData, 'title' | 'version'> {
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
] as const satisfies readonly (keyof CollectionMetadataFields)[];

export type MetadataField = (typeof METADATA_FIELDS)[number];

export type MetadataPatch = Partial<CollectionMetadataFields>;

export interface CollectionMetadata extends CollectionMetadataFields {
  romId: string;
  systemId: string;
  entryName: string;
}

export interface ArtworkCandidate extends RomArtwork {
  title: string;
}
