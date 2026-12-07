import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type {
  CatalogueProgress,
  MetadataCatalogueResult
} from '../../../contracts/plugins/metadata-catalogue';

export interface CatalogueOperationControl {
  signal: AbortSignal;
  reportProgress(progress: CatalogueProgress): void;
}

export interface CatalogueFileFormat {
  readonly name: string;
  readonly extensions: readonly string[];
}

/** Independent capability for providers that maintain a local metadata catalogue. */
export interface MetadataCatalogueManager extends RegistryIdentity {
  readonly fileFormat: CatalogueFileFormat;
  download(control: CatalogueOperationControl): Promise<MetadataCatalogueResult>;
  importFile(file: string, control: CatalogueOperationControl): Promise<MetadataCatalogueResult>;
}
