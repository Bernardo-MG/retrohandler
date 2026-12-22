export interface RomArtwork {
  type: ArtworkType;
  filename: string;
}

export const ARTWORK_TYPES = ['boxart', 'screenshot', 'title_screen', 'logo', 'fanart', 'mix'] as const;

export type ArtworkType = (typeof ARTWORK_TYPES)[number];
