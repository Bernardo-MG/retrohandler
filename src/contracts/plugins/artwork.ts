export interface CoverChoice {
  title: string;
  artworkId: string;
}

export type CoverLookup = {
  system: string;
  names: readonly string[];
};

export type CoverSearch = {
  system: string;
  query: string;
  region?: string;
};
