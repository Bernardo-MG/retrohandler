import type { RegistryIdentity } from '../../../contracts/registry-identity';
/** Transfer and extraction report bytes; importing reports records. */
export type CatalogueProgress =
  | { phase: 'download' | 'extract'; processed: number; total: number | null; unit: 'bytes' }
  | { phase: 'import'; processed: number; total: number | null; unit: 'records' };

export interface MetadataCatalogueResult {
  count: number;
}

export type MetadataCatalogueStatus = 'missing' | 'available' | 'incompatible' | 'invalid';

export interface CatalogueOperationControl {
  signal: AbortSignal;
  reportProgress(progress: CatalogueProgress): void;
}

/** Independent capability for providers that maintain a local metadata catalogue. */
export interface MetadataCatalogueManager extends RegistryIdentity {
  clearCatalogue?(): boolean;
  getCatalogueBytes?(): number | null;
  getCatalogueStatus(): MetadataCatalogueStatus | Promise<MetadataCatalogueStatus>;
  refreshCatalogue(control: CatalogueOperationControl): Promise<MetadataCatalogueResult>;
}
