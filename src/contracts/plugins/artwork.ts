import type { ArtworkType } from '../metadata/rom-metadata';

export interface CoverChoice {
  title: string;
  artworkId: string;
}

export type CoverLookup = {
  type?: ArtworkType;
  system: string;
  title: string;
  region?: string;
  revision?: string;
};

export type CoverSearch = {
  type?: ArtworkType;
  system: string;
  query: string;
  region?: string;
};
