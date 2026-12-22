import type { MetadataUpdateMode } from '../model/rom-metadata';
import type { RomArtwork, ArtworkType } from '../model/rom-artwork';

export interface CollectionArtworkRepository {
  list(romId: string): RomArtwork[];
  assign(romId: string, type: ArtworkType, filename: string, mode?: MetadataUpdateMode): boolean;
  remove(romId: string, type: ArtworkType): boolean;
  getReferencedArtworkIds(): Set<string>;
}
