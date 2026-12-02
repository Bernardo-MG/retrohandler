import type {
  AppSettings,
  BulkSystemSelection,
  CacheCleanupReceipt,
  CollectionInfo,
  CoverChoice,
  DatImportReceipt,
  ExportOptions,
  ExportPlan,
  ExportReceipt,
  GameMetadata,
  GameMetadataInput,
  IdentificationReceipt,
  IdentificationUpdate,
  LibraryPage,
  LibraryQuery,
  MetadataCandidate,
  MetadataTarget,
  ScanReceipt,
  ScanUpdate,
  SettingsPatch,
  SettingsSnapshot,
  StorageInfo,
  SystemCatalogueDefinition,
  SystemConfigurationSnapshot,
  SystemCount
} from './shared';
import type { PluginApi } from './contracts/plugins/contracts';
import type { MetadataCatalogueApi } from './contracts/plugins/metadata-catalogue';

/** Compose the desktop bridge from application and plugin capabilities. */
export interface DesktopApi extends PluginApi, MetadataCatalogueApi {
  getSystemConfiguration(): Promise<SystemConfigurationSnapshot>;
  saveSystemConfiguration(catalogue: SystemCatalogueDefinition): Promise<SystemConfigurationSnapshot>;
  resetSystemConfiguration(): Promise<SystemConfigurationSnapshot>;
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
