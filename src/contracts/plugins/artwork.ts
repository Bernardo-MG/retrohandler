import type { RegistryIdentity } from '../registry-identity';

export interface CoverChoice {
  title: string;
  artworkId: string;
}

export type CoverLookup = {
  system: string;
  title: string;
  region?: string;
  revision?: string;
};

export type CoverSearch = {
  system: string;
  query: string;
  region?: string;
};

export interface ArtworkProviderApi {
  listArtworkProviders(): Promise<RegistryIdentity[]>;
}
