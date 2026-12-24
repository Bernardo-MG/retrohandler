import type { RomArtworkData } from '../domain/model/rom-artwork';
import type { MetadataValues } from '../domain/model/rom-metadata';
export type { RomArtworkData, ArtworkType } from '../domain/model/rom-artwork';
export { ARTWORK_TYPES } from '../domain/model/rom-artwork';
export type { MetadataUpdateMode } from '../domain/model/rom-metadata';

export type { ReferenceCatalogues } from '../domain/model/rom-metadata';

/** Editable metadata projection, including ROM properties and reference codes/names. */
export type RomMetadataFields = MetadataValues;

export { METADATA_FIELDS } from '../domain/model/rom-metadata';
export type { MetadataField, MetadataPatch } from '../domain/model/rom-metadata';

export interface RomMetadataDetails extends RomMetadataFields {
  romId: string;
  systemId: string;
  entryName: string;
}

export interface ArtworkCandidate extends RomArtworkData {
  title: string;
}
