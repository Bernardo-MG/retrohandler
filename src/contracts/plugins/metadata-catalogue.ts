export interface CatalogueOperationInfo {
  label: string;
  description: string;
}

export interface MetadataCatalogueProviderInfo {
  id: string;
  name: string;
  download: CatalogueOperationInfo;
  import: CatalogueOperationInfo;
}

export interface MetadataCatalogueProgress {
  jobId: string;
  message: string;
}

export interface MetadataCatalogueResult {
  message: string;
}

export interface MetadataCatalogueApi {
  listMetadataCatalogueProviders(): Promise<MetadataCatalogueProviderInfo[]>;
  downloadMetadataCatalogue(providerId: string, jobId: string): Promise<MetadataCatalogueResult>;
  importMetadataCatalogue(providerId: string, jobId: string): Promise<MetadataCatalogueResult | null>;
  cancelMetadataCatalogueUpdate(jobId: string): Promise<boolean>;
  onMetadataCatalogueProgress(listener: (update: MetadataCatalogueProgress) => void): () => void;
}
