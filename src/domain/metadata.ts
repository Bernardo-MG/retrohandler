import type { CollectionRom } from './collection';

/** Descriptive metadata independent of ROM identity and reference associations. */
export interface RomMetadata {
  description: string | null;
  releaseDate: string | null;
  maxPlayers: number | null;
}

/** Editable metadata projection, including ROM properties and reference codes/names. */
export interface CollectionMetadataFields extends RomMetadata, Pick<CollectionRom, 'title' | 'version'> {
  genres: readonly string[];
  regions: readonly string[];
  languages: readonly string[];
  developers: readonly string[];
  publishers: readonly string[];
}

export interface Company {
  id: number;
  name: string;
}

export interface ReferenceValue {
  code: string;
  name: string;
}

export interface RomArtwork {
  type: ArtworkType;
  filename: string;
}

export const ARTWORK_TYPES = ['boxart', 'screenshot', 'title_screen', 'logo', 'fanart', 'mix'] as const;

export type ArtworkType = (typeof ARTWORK_TYPES)[number];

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
export type MetadataUpdateMode = 'replace' | 'fill-missing';

export interface CollectionMetadata extends CollectionMetadataFields {
  romId: string;
  systemId: string;
  entryName: string;
}

export interface ReferenceCatalogues {
  genres: readonly ReferenceValue[];
  regions: readonly ReferenceValue[];
  languages: readonly ReferenceValue[];
}
