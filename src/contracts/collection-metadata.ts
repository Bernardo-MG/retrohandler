import type { CollectionMetadataFields, ReferenceValue, RomArtwork } from '../domain/metadata';
export type { CollectionMetadataFields, ReferenceValue, RomArtwork, ArtworkType } from '../domain/metadata';
export { ARTWORK_TYPES } from '../domain/metadata';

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

export interface ArtworkCandidate extends RomArtwork {
  title: string;
}
