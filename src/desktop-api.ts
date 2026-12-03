import type {
  AppSettings,
  BulkSystemSelection,
  CacheCleanupReceipt,
  CollectionInfo,
  DatImportReceipt,
  ExportOptions,
  ExportPlan,
  ExportReceipt,
  IdentificationReceipt,
  IdentificationUpdate,
  LibraryPage,
  LibraryQuery,
  ScanReceipt,
  ScanUpdate,
  SettingsPatch,
  SettingsSnapshot,
  StorageInfo,
  SystemCatalogueDefinition,
  SystemConfigurationSnapshot,
  SystemCount
} from './shared';
import type { GameMetadata, GameMetadataInput } from './contracts/metadata';
import type { RomTarget } from './contracts/library';
import type { MetadataCandidate, MetadataProviderApi } from './contracts/plugins/metadata';
import type { CoverChoice, ArtworkProviderApi } from './contracts/plugins/artwork';
import type { PluginConfigurationApi } from './contracts/plugins/configuration';
import type { ExporterApi } from './contracts/plugins/export';
import type { MetadataCatalogueApi } from './contracts/plugins/metadata-catalogue';

/** Compose the desktop bridge from application and plugin capabilities. */
export interface DesktopApi
  extends PluginConfigurationApi,
    MetadataProviderApi,
    ArtworkProviderApi,
    ExporterApi,
    MetadataCatalogueApi {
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
  applyMetadataCandidate(providerId: string, target: RomTarget, id: string): Promise<GameMetadata>;
  findArtwork(providerId: string, system: string, names: string[]): Promise<string | null>;
  searchCovers(providerId: string, system: string, query: string, region?: string): Promise<CoverChoice[]>;
  metadataSave(target: RomTarget, data: GameMetadataInput): Promise<GameMetadata>;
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
