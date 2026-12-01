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
/** Metadata is optional, explicitly selected, and independent from DAT identification. */
export interface GameMetadataInput {
  title: string;
  description: string;
  released: string;
  developer: string;
  publisher: string;
  genre: string;
  provider: string;
  providerId: string | null;
  providerSlug: string | null;
  artworkId: string | null;
  /** Optional manual platform override; null restores scanner detection. */
  systemOverride?: string | null;
}
export interface GameMetadata extends GameMetadataInput {
  source: string;
  relativePath: string;
}
export interface MetadataCandidate {
  id: string;
  title: string;
  released: string;
  slug: string | null;
  platform?: string;
}
export interface MetadataTarget {
  source: string;
  relativePath: string;
}
/** Bulk edits operate on explicit games or the whole filtered result, not the current page. */
export type BulkSystemSelection =
  | {
      scope: 'selected';
      targets: MetadataTarget[];
    }
  | {
      scope: 'filtered';
      filter: Pick<LibraryQuery, 'source' | 'search' | 'system' | 'identification'>;
    };

/** Local export is preview-first; no export writes to source collections. */
export interface ExportOptions {
  source: string | null;
  destination: string;
  includeArtwork: boolean;
  overrides: Record<string, string>;
}
export interface ExportFile {
  source: string;
  relativeDestination: string;
  size: number;
  kind: 'rom' | 'artwork' | 'gamelist';
  action?: 'create' | 'update' | 'reuse';
}
export interface ExportPlan {
  destination: string;
  files: ExportFile[];
  systems: string[];
  warnings: string[];
  conflicts: string[];
  bytes: number;
  fingerprint: string;
  skippedRoms: number;
}
export interface ExportReceipt {
  copied: number;
  backups?: string[];
}
export interface CoverChoice {
  title: string;
  artworkId: string;
}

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
export type ExportPreferences = Pick<ExportOptions, 'destination' | 'includeArtwork' | 'overrides'> & {
  exporterId?: string;
};
export interface MetadataPreferences {
  startWith: string;
  artwork: string;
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

export function defaultSettings(): AppSettings {
  return {
    version: 1,
    library: {
      selected: null,
      search: '',
      system: null,
      sort: 'name',
      descending: false,
      identification: null,
      view: 'list'
    },
    export: { destination: '', includeArtwork: true, overrides: {}, exporterId: 'retropie' },
    metadata: { startWith: 'manual', artwork: 'libretro' },
    appearance: { theme: 'dark' },
    window: { bounds: null, maximized: false }
  };
}

export type PluginCapability = 'metadata' | 'artwork' | 'export';
export type PluginMappingKind = 'single' | 'multiple';
export type PluginMappings = Readonly<Record<string, string | readonly string[]>>;

/** Stable action IDs for metadata providers that support local catalogue maintenance. */
export const metadataCatalogueActionIds = {
  download: 'download',
  import: 'import'
} as const;

/** Actions are advertised by plugins; the renderer never executes arbitrary commands or paths. */
export interface PluginActionInfo {
  id: string;
  label: string;
  description: string;
}

export interface PluginActionProgress {
  jobId: string;
  message: string;
}

export interface PluginActionResult {
  message: string;
}

export interface PluginInfo {
  id: string;
  name: string;
  capabilities: PluginCapability[];
  configurable: boolean;
  actions?: PluginActionInfo[];
}

export interface PluginConfigurationSnapshot {
  pluginId: string;
  kind: PluginMappingKind;
  label: string;
  mappings: PluginMappings;
  warning: string | null;
}

export interface DesktopApi {
  getSystemConfiguration(): Promise<SystemConfigurationSnapshot>;
  saveSystemConfiguration(catalogue: SystemCatalogueDefinition): Promise<SystemConfigurationSnapshot>;
  resetSystemConfiguration(): Promise<SystemConfigurationSnapshot>;
  listPlugins(): Promise<PluginInfo[]>;
  runPluginAction(pluginId: string, actionId: string, jobId: string): Promise<PluginActionResult | null>;
  cancelPluginAction(jobId: string): Promise<boolean>;
  onPluginActionProgress(listener: (update: PluginActionProgress) => void): () => void;
  getPluginConfiguration(id: string): Promise<PluginConfigurationSnapshot>;
  savePluginConfiguration(id: string, mappings: PluginMappings): Promise<PluginConfigurationSnapshot>;
  resetPluginConfiguration(id: string): Promise<PluginConfigurationSnapshot>;
  getSettings(): Promise<SettingsSnapshot>;
  saveSettings(patch: SettingsPatch): Promise<AppSettings>;
  resetSettings(): Promise<AppSettings>;
  getStorageInfo(): Promise<StorageInfo>;
  cleanupArtworkCache(): Promise<CacheCleanupReceipt>;
  bulkAssignSystem(selection: BulkSystemSelection, systemOverride: string | null): Promise<number>;
  chooseExportFolder(): Promise<string | null>;
  previewExport(exporterId: string, options: ExportOptions): Promise<ExportPlan>;
  runExport(exporterId: string, options: ExportOptions, fingerprint: string): Promise<ExportReceipt>;

  searchMetadata(providerId: string, query: string, system: string): Promise<MetadataCandidate[]>;
  applyMetadataCandidate(providerId: string, target: MetadataTarget, id: string): Promise<GameMetadata>;
  findArtwork(providerId: string, system: string, names: string[]): Promise<string | null>;
  searchCovers(
    providerId: string,
    system: string,
    query: string,
    regionHint: string,
    refresh?: boolean
  ): Promise<CoverChoice[]>;
  metadataSave(target: MetadataTarget, data: GameMetadataInput): Promise<GameMetadata>;
  importDat(): Promise<DatImportReceipt | null>;
  identifyCollection(source: string, jobId: string): Promise<IdentificationReceipt>;
  cancelIdentification(jobId: string): Promise<boolean>;
  onIdentificationProgress(listener: (update: IdentificationUpdate) => void): () => void;
  chooseRomFolder(): Promise<string | null>;
  cancelScan(jobId: string): Promise<boolean>;
  onScanProgress(listener: (update: ScanUpdate) => void): () => void;
  scanIndexedFolder(folder: string, jobId: string): Promise<ScanReceipt>;
  listCollections(): Promise<CollectionInfo[]>;
  queryLibrary(query: LibraryQuery): Promise<LibraryPage>;
  listSystems(source: string | null): Promise<SystemCount[]>;
  renameCollection(source: string, label: string): Promise<void>;
  removeCollection(source: string): Promise<void>;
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

/** Syntax of system-folder mappings; destination filesystem rules are checked during export. */
export function isExportFolderMapping(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);
}
