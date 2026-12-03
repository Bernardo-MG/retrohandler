import type { RegistryIdentity } from '../registry-identity';
import type { MetadataFields } from '../metadata';

export interface MetadataCandidate {
  id: string;
  title: string;
  released: string;
  slug: string | null;
  platform?: string;
}

export type MetadataSearch = { query: string; system: string };

/** Metadata returned by a provider, independent of local library assignments. */
export interface ProviderMetadata extends MetadataFields {
  providerSlug: string | null;
}

export interface MetadataProviderApi {
  listMetadataProviders(): Promise<RegistryIdentity[]>;
}
