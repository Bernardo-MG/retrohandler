import { isImageId } from './image-identity';

export const ARTWORK_TYPES = ['boxart', 'screenshot', 'title_screen', 'logo', 'fanart', 'mix'] as const;

export type ArtworkType = (typeof ARTWORK_TYPES)[number];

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

  // Public methods

  public static requireType(type: ArtworkType): void {
    if (!ARTWORK_TYPES.includes(type)) {
      throw new Error('Unsupported artwork type.');
    }
  }

}
