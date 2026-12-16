import type { RegistryIdentity } from '../registry-identity';
import type { MetadataFields } from '../metadata';
import type { CollectionMetadataFields } from '../collection-metadata';

export interface MetadataCandidate {
  id: string;
  title: string;
  released: string;
  slug: string | null;
  platform?: string;
}

/** Exact searches must restrict results to the requested title and mapped platform. */
export type MetadataSearch = { query: string; system: string; exact?: boolean };

/** Metadata returned by a provider, independent of local library assignments. */
export interface ProviderMetadata extends MetadataFields {
  providerSlug: string | null;
  /** Normalized reference values and additional fields when known by this provider. */
  genres?: CollectionMetadataFields['genres'];
  developers?: CollectionMetadataFields['developers'];
  publishers?: CollectionMetadataFields['publishers'];
  regions?: CollectionMetadataFields['regions'];
  languages?: CollectionMetadataFields['languages'];
  maxPlayers?: number | null;
  version?: string | null;
}

export interface MetadataProviderApi {
  listMetadataProviders(): Promise<RegistryIdentity[]>;
}
