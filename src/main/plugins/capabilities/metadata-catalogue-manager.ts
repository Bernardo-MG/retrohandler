import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type {
  CatalogueProgress,
  MetadataCatalogueResult
} from '../../../contracts/plugins/metadata-catalogue';

export interface CatalogueOperationControl {
  signal: AbortSignal;
  reportProgress(progress: CatalogueProgress): void;
}

/** Independent capability for providers that maintain a local metadata catalogue. */
export interface MetadataCatalogueManager extends RegistryIdentity {
  refresh(control: CatalogueOperationControl): Promise<MetadataCatalogueResult>;
}
