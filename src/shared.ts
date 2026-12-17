import type { GameMetadata } from './contracts/metadata';
import type { IdentificationStatus, LibrarySort } from './contracts/library';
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
  systemId: string;
  folder: string;
  filename: string;
  bytes: number;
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
/** Preferences are stored independently of library data. */
export interface LibraryPreferences {
  search: string;
  systemId: string | null;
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

/** A registered ROM directory belonging to one system. */
export interface RomSourceInfo {
  rootPath: string;
  systemId: string;
  scannedAt: string;
  gameCount: number;
  ignored: number;
  warningCount: number;
}
export interface LibraryEntry extends Rom {
  source: string;
  sourceSystemId: string;
  identificationStatus?: IdentificationStatus;
  identifiedTitle?: string | null;
  datName?: string | null;
  metadata?: GameMetadata | null;
}
export interface SystemCount {
  systemId: string;
  count: number;
}
