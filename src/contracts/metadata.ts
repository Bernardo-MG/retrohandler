/** Local placeholder source; no provider metadata has been retrieved yet. */
export const PROVISIONAL_METADATA_SOURCE = 'provisional';

/** Descriptive fields shared by local metadata and provider results. */
export interface MetadataFields {
  title: string;
  description: string;
  released: string;
  developer: string;
  publisher: string;
  genre: string;
}

/** Metadata is optional, explicitly selected, and independent from DAT identification. */
export interface GameMetadataInput extends MetadataFields {
  provider: string;
  providerId: string | null;
  providerSlug: string | null;
  /** Omit to preserve existing artwork; null clears it. */
  artworkId?: string | null;
  /** Stable catalogue system ID; null uses the source system. */
  systemOverride?: string | null;
}

export interface GameMetadata extends GameMetadataInput {
  artworkId: string | null;
  romId: string;
}
