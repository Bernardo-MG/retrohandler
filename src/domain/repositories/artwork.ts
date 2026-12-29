import type { MetadataUpdateMode } from '../services/metadata-update-data';
import type { RomArtwork, ArtworkType } from '../model/rom-artwork';

export interface RomArtworkRepository {
  list(romId: string): RomArtwork[];
  assign(romId: string, type: ArtworkType, filename: string, mode?: MetadataUpdateMode): boolean;
  remove(romId: string, type: ArtworkType): boolean;
}

export interface ArtworkReferences {
  getReferencedArtworkIds(): Set<string>;
}
