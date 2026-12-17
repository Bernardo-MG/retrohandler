import type { RomSourceInfo } from '../../shared';

export interface RomSourceRepository {
  listRomSources(): RomSourceInfo[];
}

export interface ArtworkReferences {
  getReferencedArtworkIds(): Set<string>;
}
