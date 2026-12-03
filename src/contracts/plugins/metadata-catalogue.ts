import type { RegistryIdentity } from '../registry-identity';

export interface MetadataCatalogueProgress {
  jobId: string;
  message: string;
}

export interface MetadataCatalogueResult {
  message: string;
}

export interface MetadataCatalogueApi {
  listMetadataCatalogueProviders(): Promise<RegistryIdentity[]>;
  downloadMetadataCatalogue(providerId: string, jobId: string): Promise<MetadataCatalogueResult>;
  importMetadataCatalogue(providerId: string, jobId: string): Promise<MetadataCatalogueResult | null>;
  cancelMetadataCatalogueUpdate(jobId: string): Promise<boolean>;
  onMetadataCatalogueProgress(listener: (update: MetadataCatalogueProgress) => void): () => void;
}
