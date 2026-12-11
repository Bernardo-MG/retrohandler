import type { RegistryIdentity } from '../registry-identity';
import type { MetadataFields } from '../metadata';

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
}

export interface MetadataProviderApi {
  listMetadataProviders(): Promise<RegistryIdentity[]>;
}
