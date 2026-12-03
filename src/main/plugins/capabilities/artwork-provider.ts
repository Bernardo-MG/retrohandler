import type { CoverChoice, CoverLookup, CoverSearch } from '../../../contracts/plugins/artwork';

export interface ArtworkProvider {
  readonly id: string;
  readonly name: string;

  findCover(query: CoverLookup): Promise<string | null>;
  searchCovers(query: CoverSearch): Promise<CoverChoice[]>;
}
