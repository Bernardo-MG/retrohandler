import type { RegistryIdentity } from '../registry-identity';
import type { ArtworkType } from '../collection-metadata';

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

export interface ArtworkProviderApi {
  listArtworkProviders(): Promise<RegistryIdentity[]>;
}
