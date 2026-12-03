import type {
  BulkSystemSelection,
  CollectionInfo,
  IdentificationResult,
  LibraryEntry,
  LibraryPage,
  LibraryQuery,
  ScanResult,
  SystemCount
} from '../../shared';
import type { GameMetadata, GameMetadataInput } from '../../contracts/metadata';
import type { MetadataCandidate } from '../../contracts/plugins/metadata';
import type { ParsedDat, FingerprintMatch } from './identification';
import type { FileFingerprint } from '../components/hashing/content-fingerprint';

export interface ScanRepository {
  saveScan(result: ScanResult): void;
}

export interface CollectionRepository extends ScanRepository {
  listCollections(): CollectionInfo[];
  renameCollection(source: string, label: string): void;
  removeCollection(source: string): void;
}

export interface RomRepository {
  queryLibrary(query: LibraryQuery): LibraryPage;
  listSystems(source: string | null): SystemCount[];
}

export interface IdentificationRepository {
  importDat(dat: ParsedDat): { name: string; count: number };
  entriesForIdentification(source: string): LibraryEntry[];
  cachedFingerprint(
    source: string,
    relativePath: string,
    size: number,
    modifiedMs: number
  ): FileFingerprint | null;
  matchFingerprint(hashes: FileFingerprint): FingerprintMatch;
  saveIdentification(source: string, results: readonly IdentificationResult[]): void;
}

export interface SystemOverrideRepository {
  bulkAssignSystem(selection: BulkSystemSelection, systemOverride: string | null): number;
}

export interface MetadataRepository {
  saveMetadata(source: string, relativePath: string, metadata: GameMetadataInput): GameMetadata;
}

export interface ArtworkReferences {
  getReferencedArtworkIds(): Set<string>;
}

export interface LaunchBoxGame {
  id: number;
  title: string;
  platform: string;
  released: string;
  description: string;
  developer: string;
  publisher: string;
  genre: string;
}

export interface LaunchBoxImportRepository {
  beginLaunchBoxImport(): void;
  addLaunchBoxGame(game: LaunchBoxGame): void;
  finishLaunchBoxImport(): number;
  abortLaunchBoxImport(): void;
}

/** Numeric catalogue matches stay inside the LaunchBox adapter. */
export type LaunchBoxMatch = Omit<MetadataCandidate, 'id'> & { id: number };

export interface LaunchBoxRepository extends LaunchBoxImportRepository {
  searchLaunchBox(query: string, system: string): LaunchBoxMatch[];
  getLaunchBoxGame(id: number): LaunchBoxGame | null;
}
