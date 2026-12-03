import type { GameMetadata } from './contracts/metadata';
import type { RomTarget } from './contracts/library';
import type { ExportPreferences, MetadataPreferences } from './contracts/settings';

export interface SystemDefinition {
  readonly id: string;
  readonly name: string;
  readonly manufacturer: string | null;
  readonly extensions: readonly string[];
}

export interface SystemCatalogueDefinition {
  readonly systems: readonly SystemDefinition[];
}

export interface SystemConfigurationSnapshot {
  catalogue: SystemCatalogueDefinition;
  warning: string | null;
}

export type Rom = {
  id: string;
  name: string;
  system: string;
  relativePath: string;
  extension: string;
  bytes: number;
};
export type ScanResult = {
  source: string;
  games: Rom[];
  ignored: number;
  scannedAt: string;
  warnings?: ScanWarning[];
};
export interface ScanWarning {
  relativePath: string;
  message: string;
}
export interface ScanProgress {
  filesVisited: number;
  gamesFound: number;
  directoriesVisited: number;
  ignored: number;
  warnings: number;
  currentPath: string;
}
export interface ScanUpdate {
  jobId: string;
  progress: ScanProgress;
}
export type IdentificationStatus =
  | 'pending'
  | 'verified'
  | 'probable'
  | 'ambiguous'
  | 'unknown'
  | 'unsupported'
  | 'error';
export interface IdentificationProgress {
  processed: number;
  total: number;
  verified: number;
  probable: number;
  ambiguous: number;
  unknown: number;
  unsupported: number;
  errors: number;
  currentPath: string;
}
export interface IdentificationUpdate {
  jobId: string;
  progress: IdentificationProgress;
}
export interface IdentificationResult {
  source: string;
  relativePath: string;
  status: IdentificationStatus;
  title: string | null;
  datName: string | null;
  fingerprint: {
    crc32: string;
    md5: string;
    sha1: string;
    size: number;
    modifiedMs: number;
  } | null;
}
export interface DatImportReceipt {
  name: string;
  count: number;
}
export interface IdentificationReceipt {
  processed: number;
  verified: number;
  probable: number;
  ambiguous: number;
  unknown: number;
  unsupported: number;
  errors: number;
}
/** Bulk edits operate on explicit games or the whole filtered result, not the current page. */
export type BulkSystemSelection =
  | {
      scope: 'selected';
      targets: RomTarget[];
    }
  | {
      scope: 'filtered';
      filter: Pick<LibraryQuery, 'source' | 'search' | 'system' | 'identification'>;
    };

/** Preferences are stored independently of library data. */
export interface LibraryPreferences {
  selected: string | null;
  search: string;
  system: string | null;
  sort: LibrarySort;
  descending: boolean;
  identification: IdentificationStatus | null;
  view: 'list' | 'grid';
}
export interface AppearancePreferences {
  theme: 'dark' | 'light' | 'system';
}
export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface WindowPreferences {
  bounds: WindowBounds | null;
  maximized: boolean;
}
export interface AppSettings {
  version: 1;
  library: LibraryPreferences;
  export: ExportPreferences;
  metadata: MetadataPreferences;
  appearance: AppearancePreferences;
  window: WindowPreferences;
}
export type SettingsPatch = Partial<Pick<AppSettings, 'library' | 'export' | 'metadata' | 'appearance'>>;
export interface SettingsSnapshot {
  settings: AppSettings;
  warning: string | null;
}
export interface StorageInfo {
  databasePath: string;
  settingsPath: string;
  artworkPath: string;
  artworkFiles: number;
  artworkBytes: number;
  reclaimableFiles: number;
  reclaimableBytes: number;
}
export interface CacheCleanupReceipt {
  removedFiles: number;
  removedBytes: number;
  failedFiles: number;
}

export type PlatformId = string;

export interface CollectionSource {
  id: string;
  rootPath: string;
  label: string;
}

export interface RomFile {
  id: string;
  sourceId: string;
  relativePath: string;
  bytes: number;
  modifiedAt: string | null;
  sha256?: string;
}

export interface Game {
  id: string;
  platformId: PlatformId | null;
  title: string;
}

/** SQLite-backed collection browser; values are serialized across Electron IPC. */
export interface CollectionInfo {
  rootPath: string;
  label: string;
  scannedAt: string;
  gameCount: number;
  ignored: number;
  warningCount: number;
}
export type LibrarySort = 'name' | 'system' | 'bytes';
export interface LibraryQuery {
  identification?: IdentificationStatus | null;
  source: string | null;
  search: string;
  system: string | null;
  sort: LibrarySort;
  descending: boolean;
  offset: number;
  limit: number;
}
export interface LibraryEntry extends Rom {
  source: string;
  identificationStatus?: IdentificationStatus;
  identifiedTitle?: string | null;
  datName?: string | null;
  metadata?: GameMetadata | null;
}
export interface LibraryPage {
  items: LibraryEntry[];
  total: number;
}
export interface SystemCount {
  system: string;
  count: number;
}
export interface ScanReceipt {
  source: string;
  gameCount: number;
  warningCount: number;
}
