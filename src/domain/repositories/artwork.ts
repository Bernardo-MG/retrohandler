import type { MetadataUpdateMode } from '../model/rom-metadata';
import type { RomArtworkData, ArtworkType } from '../model/rom-artwork';

export interface CollectionArtworkRepository {
  list(romId: string): RomArtworkData[];
  assign(romId: string, type: ArtworkType, filename: string, mode?: MetadataUpdateMode): boolean;
  remove(romId: string, type: ArtworkType): boolean;
  getReferencedArtworkIds(): Set<string>;
}
