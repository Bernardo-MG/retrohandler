import type { RomArtwork } from '../domain/metadata';
export type { CollectionMetadataFields, ReferenceValue, RomArtwork, ArtworkType } from '../domain/metadata';
export { ARTWORK_TYPES, METADATA_FIELDS } from '../domain/metadata';

export type {
  MetadataField,
  MetadataPatch,
  MetadataUpdateMode,
  CollectionMetadata,
  ReferenceCatalogues
} from '../domain/metadata';

export interface ArtworkCandidate extends RomArtwork {
  title: string;
}
