import type { RomArtwork } from '../domain/model/rom-artwork';
export type { CollectionMetadataFields } from '../domain/model/rom-metadata';
export type { ReferenceValue } from '../domain/model/reference-value';
export type { RomArtwork, ArtworkType } from '../domain/model/rom-artwork';
export { ARTWORK_TYPES } from '../domain/model/rom-artwork';
export { METADATA_FIELDS } from '../domain/model/rom-metadata';

export type {
  MetadataField,
  MetadataPatch,
  MetadataUpdateMode,
  CollectionMetadata
} from '../domain/model/rom-metadata';
export type { ReferenceCatalogues } from '../domain/model/reference-value';

export interface ArtworkCandidate extends RomArtwork {
  title: string;
}
