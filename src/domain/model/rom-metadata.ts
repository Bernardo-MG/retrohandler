import type { Rom } from './rom';

/** Descriptive metadata independent of ROM identity and reference associations. */
export interface RomMetadata {
  description: string | null;
  releaseDate: string | null;
  maxPlayers: number | null;
}

/** Editable metadata projection, including ROM properties and reference codes/names. */
export interface CollectionMetadataFields extends RomMetadata, Pick<Rom, 'title' | 'version'> {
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

export type MetadataUpdateMode = 'replace' | 'fill-missing';

export interface CollectionMetadata extends CollectionMetadataFields {
  romId: string;
  systemId: string;
  entryName: string;
}
