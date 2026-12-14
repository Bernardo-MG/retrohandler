/** A collection job fills missing data and never replaces an existing manual assignment. */
export interface EnrichmentRequest {
  systemId: string | null;
  metadataProviderId: string;
  artworkProviderId: string;
}

export interface EnrichmentReceipt {
  processed: number;
  metadataAdded: number;
  coversAdded: number;
  unresolved: number;
  errors: number;
  cancelled: boolean;
}

export interface EnrichmentProgress extends EnrichmentReceipt {
  total: number;
  title: string;
  lastError: string | null;
}

export interface EnrichmentApi {
  enrichCollection(request: EnrichmentRequest, jobId: string): Promise<EnrichmentReceipt>;
  cancelEnrichment(jobId: string): Promise<boolean>;
  onEnrichmentProgress(
    listener: (update: { jobId: string; progress: EnrichmentProgress }) => void
  ): () => void;
}
