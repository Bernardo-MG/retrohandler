import type { CoverChoice } from '../../shared';
export type { CoverChoice } from '../../shared';

export type CoverLookup = {
  system: string;
  names: readonly string[];
};

export type CoverSearch = {
  system: string;
  query: string;
  regionHint: string;
  refresh?: boolean;
};

export interface ArtworkProvider {
  readonly id: string;
  readonly name: string;

  findCover(query: CoverLookup): Promise<string | null>;
  searchCovers(query: CoverSearch): Promise<CoverChoice[]>;
}
