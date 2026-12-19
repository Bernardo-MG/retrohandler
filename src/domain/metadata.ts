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
