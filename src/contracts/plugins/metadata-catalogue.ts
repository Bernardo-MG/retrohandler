import type { RegistryIdentity } from '../registry-identity';

/** Transfer and extraction report bytes; importing reports records. */
export type CatalogueProgress =
  | { phase: 'download' | 'extract'; processed: number; total: number | null; unit: 'bytes' }
  | { phase: 'import'; processed: number; total: number | null; unit: 'records' };

interface MetadataCatalogueProgress {
  jobId: string;
  progress: CatalogueProgress;
}

export interface MetadataCatalogueResult {
  count: number;
}

export type MetadataCatalogueStatus = 'missing' | 'available' | 'incompatible' | 'invalid';

export interface MetadataCatalogueApi {
  listMetadataCatalogueProviders(): Promise<RegistryIdentity[]>;
  getMetadataCatalogueStatus(providerId: string): Promise<MetadataCatalogueStatus>;
  clearMetadataCatalogue(providerId: string): Promise<boolean>;
  refreshMetadataCatalogue(providerId: string, jobId: string): Promise<MetadataCatalogueResult>;
  cancelMetadataCatalogueUpdate(jobId: string): Promise<boolean>;
  onMetadataCatalogueProgress(listener: (update: MetadataCatalogueProgress) => void): () => void;
}
