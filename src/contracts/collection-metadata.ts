/** Collection values are independent of provider identifiers and filesystem locations. */
export interface CollectionMetadataFields {
  title: string;
  version: string | null;
  description: string | null;
  releaseDate: string | null;
  maxPlayers: number | null;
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

export interface ReferenceValue {
  code: string;
  name: string;
}

export interface ReferenceCatalogues {
  genres: readonly ReferenceValue[];
  regions: readonly ReferenceValue[];
  languages: readonly ReferenceValue[];
}

export const ARTWORK_TYPES = ['boxart', 'screenshot', 'title_screen', 'logo', 'fanart', 'mix'] as const;
export type ArtworkType = (typeof ARTWORK_TYPES)[number];

export interface RomArtwork {
  type: ArtworkType;
  filename: string;
}

export interface ArtworkCandidate extends RomArtwork {
  title: string;
}
