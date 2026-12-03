import type { RegistryIdentity } from '../registry-identity';

/** Transfer and extraction report bytes; importing reports records. */
export type CatalogueProgress =
  | { phase: 'download' | 'extract'; processed: number; total: number | null; unit: 'bytes' }
  | { phase: 'import'; processed: number; total: number | null; unit: 'records' };

export interface MetadataCatalogueProgress {
  jobId: string;
  progress: CatalogueProgress;
}

export interface MetadataCatalogueResult {
  count: number;
}

export interface MetadataCatalogueApi {
  listMetadataCatalogueProviders(): Promise<RegistryIdentity[]>;
  downloadMetadataCatalogue(providerId: string, jobId: string): Promise<MetadataCatalogueResult>;
  importMetadataCatalogue(providerId: string, jobId: string): Promise<MetadataCatalogueResult | null>;
  cancelMetadataCatalogueUpdate(jobId: string): Promise<boolean>;
  onMetadataCatalogueProgress(listener: (update: MetadataCatalogueProgress) => void): () => void;
}
