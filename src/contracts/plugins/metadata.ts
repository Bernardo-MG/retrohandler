import type { RegistryIdentity } from '../registry-identity';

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
export interface ProviderMetadata {
  title: string;
  description: string;
  released: string;
  developer: string;
  publisher: string;
  genre: string;
  providerSlug: string | null;
  /** Normalized reference values and additional fields when known by this provider. */
  genres?: readonly string[];
  developers?: readonly string[];
  publishers?: readonly string[];
  regions?: readonly string[];
  languages?: readonly string[];
  maxPlayers?: number | null;
  version?: string | null;
}

export interface MetadataSearchProgress {
  message: string;
  unit?: 'bytes' | 'records';
  processed: number;
  total: number | null;
}

export interface MetadataProviderApi {
  onMetadataSearchProgress(
    listener: (update: { jobId: string; progress: MetadataSearchProgress }) => void
  ): () => void;
  cancelMetadataSearch(jobId: string): Promise<boolean>;
  listMetadataProviders(): Promise<RegistryIdentity[]>;
}
