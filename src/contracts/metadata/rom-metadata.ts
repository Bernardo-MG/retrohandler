import type { ArtworkType } from '../../domain/model/rom-artwork';
import type { MetadataValues } from '../../domain/services/metadata-update-data';
export type { RomArtworkData, ArtworkType } from '../../domain/model/rom-artwork';
export { ARTWORK_TYPES } from '../../domain/model/rom-artwork';

export type { ReferenceCatalogues } from '../../domain/model/reference-catalogues';

export { METADATA_FIELDS } from '../../domain/services/metadata-update-data';
export type { MetadataField, MetadataPatch } from '../../domain/services/metadata-update-data';

export interface RomMetadataDetails extends MetadataValues {
  romId: string;
  systemId: string;
  entryName: string;
}

export interface ArtworkCandidate {
  readonly type: ArtworkType;
  readonly filename: string;
  title: string;
}
