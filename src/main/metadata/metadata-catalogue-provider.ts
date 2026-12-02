import type {
  CatalogueOperationInfo,
  MetadataCatalogueResult
} from '../../contracts/plugins/metadata-catalogue';

export interface CatalogueOperationControl {
  signal: AbortSignal;
  reportProgress(message: string): void;
}

export interface CatalogueFileFormat {
  readonly name: string;
  readonly extensions: readonly string[];
}

/** Independent capability for providers that maintain a local metadata catalogue. */
export interface MetadataCatalogueProvider {
  readonly id: string;
  readonly name: string;
  readonly downloadInfo: Readonly<CatalogueOperationInfo>;
  readonly importInfo: Readonly<CatalogueOperationInfo>;
  readonly fileFormat: CatalogueFileFormat;
  download(control: CatalogueOperationControl): Promise<MetadataCatalogueResult>;
  importFile(file: string, control: CatalogueOperationControl): Promise<MetadataCatalogueResult>;
}
