import type { ScanProgress, ScanWarning } from '../shared';
import type { RomData } from '../domain/model/rom';
import type { RomFileDetails } from './rom-file-details';
import type {
  Identification,
  DatCatalogueReceipt,
  DatComparison,
  FileInspectionReceipt
} from './identification';
import type {
  LibraryBrowseQuery,
  LibraryEntry,
  LibraryPage,
  LibraryStatistics,
  GameGroup
} from './library-browse';
import type {
  ArtworkCandidate,
  ArtworkType,
  RomMetadataDetails,
  MetadataField,
  MetadataPatch,
  ReferenceCatalogues,
  RomArtworkData
} from './rom-metadata';
import type { CoverLookup, CoverSearch } from './plugins/artwork';
import type { RegistryIdentity } from './registry-identity';

export interface RomScanReceipt {
  root: string;
  systemId: string;
  roms: RomData[];
  ignored: number;
  warnings: ScanWarning[];
}

export interface RomEnrichmentResult {
  processed: number;
  metadataUpdated: number;
  artworksAdded: number;
  unresolved: number;
  errors: number;
  cancelled: boolean;
}

export interface RomEnrichmentProgress extends RomEnrichmentResult {
  total: number;
  romId: string;
  lastError: string | null;
}

export interface RomEnrichmentRequest {
  systemId: string | null;
  metadataProviderId?: string;
  artworkProviderId?: string;
  artworkTypes?: readonly ArtworkType[];
}

export interface InspectionProgress {
  receipt: FileInspectionReceipt;
  processed: number;
  total: number;
}

export interface RomArtworkProvider extends RegistryIdentity {
  artworkTypes: readonly ArtworkType[];
}

/** Renderer-facing operations on logical releases; no repository or filesystem objects cross IPC. */
export interface LibraryApi {
  queryCollection(query: LibraryBrowseQuery, jobId: string): Promise<LibraryPage<LibraryEntry>>;
  cancelCollectionQuery(jobId: string): Promise<boolean>;
  getCollectionStatistics(): Promise<LibraryStatistics>;
  getCollectionFiles(romId: string): Promise<RomFileDetails[]>;
  chooseCollectionFolder(): Promise<string | null>;
  scanCollection(folder: string, systemId: string, jobId: string): Promise<RomScanReceipt>;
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
    listener: (update: { jobId: string; progress: InspectionProgress }) => void
  ): () => void;
  getCollectionIdentification(romId: string): Promise<Identification>;
  compareCollectionRom(romId: string, datGameId: number): Promise<DatComparison>;
  getCollectionMetadata(romId: string): Promise<RomMetadataDetails | null>;
  getReferenceCatalogues(): Promise<ReferenceCatalogues>;
  updateCollectionMetadata(romId: string, patch: MetadataPatch): Promise<RomMetadataDetails>;
  applyCollectionMetadata(
    providerId: string,
    romId: string,
    candidateId: string,
    fields: readonly MetadataField[]
  ): Promise<RomMetadataDetails>;
  listCollectionArtworks(romId: string): Promise<RomArtworkData[]>;
  listCollectionArtworkProviders(): Promise<RomArtworkProvider[]>;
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
  enrichCollectionMetadata(request: RomEnrichmentRequest, jobId: string): Promise<RomEnrichmentResult>;
  cancelCollectionEnrichment(jobId: string): Promise<boolean>;
  onCollectionEnrichmentProgress(
    listener: (update: { jobId: string; progress: RomEnrichmentProgress }) => void
  ): () => void;
}
