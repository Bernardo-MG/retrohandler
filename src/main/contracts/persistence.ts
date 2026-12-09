import type {
  BulkSystemSelection,
  DatImportReceipt,
  RomSourceInfo,
  IdentificationResult,
  LibraryEntry,
  LibraryPage,
  LibraryQuery,
  ScanResult,
  SystemCount
} from '../../shared';
import type { GameMetadata, GameMetadataInput } from '../../contracts/metadata';
import type { ParsedDat, FingerprintMatch } from './identification';
import type { FileFingerprint } from '../components/hashing/content-fingerprint';

export interface ScanRepository {
  saveScan(result: ScanResult): void;
}

export interface RomSourceRepository extends ScanRepository {
  listRomSources(): RomSourceInfo[];
  removeRomSource(source: string): void;
}

export interface RomRepository {
  queryLibrary(query: LibraryQuery): LibraryPage;
  selectExportEntries(systemId: string | null): LibraryEntry[];
  listSystems(): SystemCount[];
}

export interface IdentificationRepository {
  /** Return null without changing entries if replacement of an existing name is not authorized. */
  importDat(dat: ParsedDat, replaceExisting: boolean): DatImportReceipt | null;
  entriesForIdentification(systemId: string): LibraryEntry[];
  cachedFingerprint(romId: string, size: number, modifiedMs: number): FileFingerprint | null;
  matchFingerprint(hashes: FileFingerprint): FingerprintMatch;
  saveIdentification(results: readonly IdentificationResult[]): void;
}

export interface SystemOverrideRepository {
  bulkAssignSystem(selection: BulkSystemSelection, systemOverride: string | null): number;
}

export interface MetadataRepository {
  saveMetadata(romId: string, metadata: GameMetadataInput): GameMetadata;
}

export interface ArtworkReferences {
  getReferencedArtworkIds(): Set<string>;
}
