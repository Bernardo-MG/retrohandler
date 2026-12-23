export const ARTWORK_TYPES = ['boxart', 'screenshot', 'title_screen', 'logo', 'fanart', 'mix'] as const;

export type ArtworkType = (typeof ARTWORK_TYPES)[number];

/** A content address is independent of the cache that stores the image. */
export const isImageId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{64}\.(jpg|png|webp)$/.test(id);

export interface RomArtworkData {
  readonly type: ArtworkType;
  readonly filename: string;
}

/** An artwork value associated with a ROM by its owner and type. */
export class RomArtwork implements RomArtworkData {
  constructor(
    public readonly type: ArtworkType,
    public readonly filename: string
  ) {
    RomArtwork.requireType(type);
    if (!isImageId(filename)) {
      throw new Error('Invalid artwork filename.');
    }
  }

  public static requireType(type: ArtworkType): void {
    if (!ARTWORK_TYPES.includes(type)) {
      throw new Error('Unsupported artwork type.');
    }
  }
}
