import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';
import type { RomValidationData } from '../../domain/model/rom-validation';
import type { RomData } from '../../domain/model/rom';
import type { ScanProgress, ScanWarning } from './rom-scan';
import type { RomEntryPointData } from '../../domain/model/rom-entry-point';
import type { RomDiskData } from '../../domain/model/rom-disk';
import type { DatMatchingProgress, DatMatchingResult, ValidationSummary } from '../rom-validation';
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
} from '../metadata/rom-metadata';
import type { CoverSearch } from '../plugins/artwork';
import type { RegistryIdentity } from '../registry-identity';

import type { DatGameQuery, DatGameRecord, DatGameDetails, DatCoverage } from '../dat-browse';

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

export interface RomArtworkProvider extends RegistryIdentity {
  artworkTypes: readonly ArtworkType[];
}

/** Renderer-facing operations on logical releases; no repository or filesystem objects cross IPC. */
export interface LibraryApi {
  queryLibrary(query: LibraryBrowseQuery, jobId: string): Promise<LibraryPage<LibraryEntry>>;
  cancelLibraryQuery(jobId: string): Promise<boolean>;
  onLibraryQueryProgress(
    listener: (update: { jobId: string; progress: { processed: number; total: number } }) => void
  ): () => void;
  getLibraryStatistics(): Promise<LibraryStatistics>;
  getRomEntryPoints(romId: string): Promise<RomEntryPointData[]>;
  getRomDisks(romId: string): Promise<RomDiskData[]>;
  chooseRomLaunchPaths(romId: string): Promise<string[]>;
  updateRomLaunchPaths(
    romId: string,
    entryPoints: readonly Omit<RomEntryPointData, 'id' | 'romId'>[],
    disks: readonly Omit<RomDiskData, 'id' | 'romId'>[]
  ): Promise<void>;
  chooseRomFolder(): Promise<string | null>;
  scanRoms(folder: string, systemId: string, jobId: string): Promise<RomScanReceipt>;
  cancelRomScan(jobId: string): Promise<boolean>;
  onRomScanProgress(listener: (update: { jobId: string; progress: ScanProgress }) => void): () => void;
  removeRoms(romIds: readonly string[]): Promise<number>;
  assignRomSystem(systemId: string, romIds: readonly string[]): Promise<number>;
  listGameGroups(): Promise<GameGroup[]>;
  createGameGroup(title: string, romIds: readonly string[]): Promise<GameGroup>;
  renameGameGroup(id: number, title: string): Promise<GameGroup>;
  setGameGroup(gameId: number | null, romIds: readonly string[]): Promise<number>;
  removeGameGroup(id: number): Promise<boolean>;
  queryDatGames(query: DatGameQuery): Promise<LibraryPage<DatGameRecord>>;
  getDatCoverage(datId: number): Promise<DatCoverage>;
  getDatGame(id: number): Promise<DatGameDetails | null>;
  listDatCatalogues(): Promise<DatCatalogueSummary[]>;
  chooseDatFile(): Promise<string | null>;
  importDatCatalogue(
    filename: string,
    systemId: string,
    replaceExisting: boolean
  ): Promise<DatCatalogueSummary | null>;
  assignDatSystem(id: number, systemId: string): Promise<boolean>;
  renameDatCatalogue(id: number, name: string): Promise<boolean>;
  removeDatCatalogue(id: number): Promise<boolean>;
  validateDatCatalogue(datId: number, jobId: string): Promise<DatMatchingResult>;
  cancelDatMatching(jobId: string): Promise<boolean>;
  onDatMatchingProgress(
    listener: (update: { jobId: string; progress: DatMatchingProgress }) => void
  ): () => void;
  validateCartridge(romId: string, datId: number): Promise<RomValidationData[]>;
  getRomValidationSummary(romId: string): Promise<ValidationSummary>;
  getRomMetadata(romId: string): Promise<RomMetadataDetails | null>;
  getReferenceCatalogues(): Promise<ReferenceCatalogues>;
  updateRomMetadata(romId: string, patch: MetadataPatch): Promise<RomMetadataDetails>;
  previewRomMetadata(providerId: string, romId: string, candidateId: string): Promise<MetadataPatch>;
  applyRomMetadata(
    providerId: string,
    romId: string,
    candidateId: string,
    fields: readonly MetadataField[]
  ): Promise<RomMetadataDetails>;
  listRomArtworks(romId: string): Promise<RomArtworkData[]>;
  listArtworkProviders(): Promise<RomArtworkProvider[]>;
  searchRomArtwork(
    providerId: string,
    query: CoverSearch & { type: ArtworkType }
  ): Promise<ArtworkCandidate[]>;
  assignRomArtwork(romId: string, type: ArtworkType, filename: string): Promise<boolean>;
  removeRomArtwork(romId: string, type: ArtworkType): Promise<boolean>;
  enrichRomMetadata(request: RomEnrichmentRequest, jobId: string): Promise<RomEnrichmentResult>;
  cancelRomEnrichment(jobId: string): Promise<boolean>;
  onRomEnrichmentProgress(
    listener: (update: { jobId: string; progress: RomEnrichmentProgress }) => void
  ): () => void;
}
