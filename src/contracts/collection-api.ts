import type { ScanProgress, ScanWarning } from '../shared';
import type { RomData } from '../domain/model/rom';
import type { CollectionFileDetails } from './collection';
import type {
  Identification,
  DatCatalogueReceipt,
  DatComparison,
  FileInspectionReceipt
} from './collection-identification';
import type {
  CollectionBrowseQuery,
  CollectionLibraryEntry,
  CollectionLibraryPage,
  CollectionLibraryStatistics,
  GameGroup
} from './collection-library';
import type {
  ArtworkCandidate,
  ArtworkType,
  CollectionMetadata,
  MetadataField,
  MetadataPatch,
  ReferenceCatalogues,
  RomArtworkData
} from './collection-metadata';
import type { CoverLookup, CoverSearch } from './plugins/artwork';
import type { RegistryIdentity } from './registry-identity';

export interface CollectionScanReceipt {
  root: string;
  systemId: string;
  roms: RomData[];
  ignored: number;
  warnings: ScanWarning[];
}

export interface CollectionEnrichmentResult {
  processed: number;
  metadataUpdated: number;
  artworksAdded: number;
  unresolved: number;
  errors: number;
  cancelled: boolean;
}

export interface CollectionEnrichmentProgress extends CollectionEnrichmentResult {
  total: number;
  romId: string;
  lastError: string | null;
}

export interface CollectionEnrichmentRequest {
  systemId: string | null;
  metadataProviderId?: string;
  artworkProviderId?: string;
  artworkTypes?: readonly ArtworkType[];
}

export interface CollectionInspectionProgress {
  receipt: FileInspectionReceipt;
  processed: number;
  total: number;
}

export interface CollectionArtworkProvider extends RegistryIdentity {
  artworkTypes: readonly ArtworkType[];
}

/** Renderer-facing operations on logical releases; no repository or filesystem objects cross IPC. */
export interface CollectionApi {
  queryCollection(
    query: CollectionBrowseQuery,
    jobId: string
  ): Promise<CollectionLibraryPage<CollectionLibraryEntry>>;
  cancelCollectionQuery(jobId: string): Promise<boolean>;
  getCollectionStatistics(): Promise<CollectionLibraryStatistics>;
  getCollectionFiles(romId: string): Promise<CollectionFileDetails[]>;
  chooseCollectionFolder(): Promise<string | null>;
  scanCollection(folder: string, systemId: string, jobId: string): Promise<CollectionScanReceipt>;
  cancelCollectionScan(jobId: string): Promise<boolean>;
  onCollectionScanProgress(listener: (update: { jobId: string; progress: ScanProgress }) => void): () => void;
  relocateCollectionRom(romId: string, directory: string, entryName: string): Promise<RomData>;
  removeCollectionRoms(romIds: readonly string[]): Promise<number>;
  setCollectionSystem(systemId: string, romIds: readonly string[]): Promise<number>;
  listGameGroups(): Promise<GameGroup[]>;
  createGameGroup(title: string, romIds: readonly string[]): Promise<GameGroup>;
  renameGameGroup(id: number, title: string): Promise<GameGroup>;
  setGameGroup(gameId: number | null, romIds: readonly string[]): Promise<number>;
  removeGameGroup(id: number): Promise<boolean>;
  listCollectionDats(): Promise<DatCatalogueReceipt[]>;
  importCollectionDat(): Promise<DatCatalogueReceipt | null>;
  removeCollectionDat(id: number): Promise<boolean>;
  inspectCollectionRom(romId: string, jobId: string): Promise<FileInspectionReceipt[]>;
  inspectCollectionSystem(systemId: string, jobId: string): Promise<FileInspectionReceipt[]>;
  cancelCollectionInspection(jobId: string): Promise<boolean>;
  onCollectionInspectionProgress(
    listener: (update: { jobId: string; progress: CollectionInspectionProgress }) => void
  ): () => void;
  getCollectionIdentification(romId: string): Promise<Identification>;
  compareCollectionRom(romId: string, datGameId: number): Promise<DatComparison>;
  getCollectionMetadata(romId: string): Promise<CollectionMetadata | null>;
  getReferenceCatalogues(): Promise<ReferenceCatalogues>;
  updateCollectionMetadata(romId: string, patch: MetadataPatch): Promise<CollectionMetadata>;
  applyCollectionMetadata(
    providerId: string,
    romId: string,
    candidateId: string,
    fields: readonly MetadataField[]
  ): Promise<CollectionMetadata>;
  listCollectionArtworks(romId: string): Promise<RomArtworkData[]>;
  listCollectionArtworkProviders(): Promise<CollectionArtworkProvider[]>;
  findCollectionArtwork(
    providerId: string,
    query: CoverLookup & { type: ArtworkType }
  ): Promise<string | null>;
  searchCollectionArtwork(
    providerId: string,
    query: CoverSearch & { type: ArtworkType }
  ): Promise<ArtworkCandidate[]>;
  assignCollectionArtwork(romId: string, type: ArtworkType, filename: string): Promise<boolean>;
  removeCollectionArtwork(romId: string, type: ArtworkType): Promise<boolean>;
  enrichCollectionMetadata(
    request: CollectionEnrichmentRequest,
    jobId: string
  ): Promise<CollectionEnrichmentResult>;
  cancelCollectionEnrichment(jobId: string): Promise<boolean>;
  onCollectionEnrichmentProgress(
    listener: (update: { jobId: string; progress: CollectionEnrichmentProgress }) => void
  ): () => void;
}
