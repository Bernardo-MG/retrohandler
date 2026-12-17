import type { CollectionApi } from './contracts/collection-api';
import type { EnrichmentApi } from './contracts/enrichment';
import type {
  AppSettings,
  BulkSystemSelection,
  CacheCleanupReceipt,
  RomSourceInfo,
  DatImportReceipt,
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
import type { CoverChoice, CoverLookup, ArtworkProviderApi } from './contracts/plugins/artwork';
import type { PluginConfigurationApi } from './contracts/plugins/configuration';
import type { ExporterApi } from './contracts/plugins/export';
import type { MetadataCatalogueApi } from './contracts/plugins/metadata-catalogue';

export interface SystemsApi {
  getSystemConfiguration(): Promise<SystemConfigurationSnapshot>;
  saveSystemConfiguration(catalogue: SystemCatalogueDefinition): Promise<SystemConfigurationSnapshot>;
  resetSystemConfiguration(): Promise<SystemConfigurationSnapshot>;
}

export interface SettingsApi {
  getSettings(): Promise<SettingsSnapshot>;
  saveSettings(patch: SettingsPatch): Promise<AppSettings>;
  resetSettings(): Promise<AppSettings>;
  getStorageInfo(): Promise<StorageInfo>;
  cleanupArtworkCache(): Promise<CacheCleanupReceipt>;
}

export interface LibraryApi {
  listRomSources(): Promise<RomSourceInfo[]>;
  queryLibrary(query: LibraryQuery): Promise<LibraryPage>;
  listSystems(): Promise<SystemCount[]>;
  removeRomSource(source: string): Promise<void>;
  bulkAssignSystem(selection: BulkSystemSelection, systemOverride: string | null): Promise<number>;
}

export interface IdentificationApi {
  importDat(): Promise<DatImportReceipt | null>;
  identifySystem(systemId: string, jobId: string): Promise<IdentificationReceipt>;
  cancelIdentification(jobId: string): Promise<boolean>;
  onIdentificationProgress(listener: (update: IdentificationUpdate) => void): () => void;
}

export interface ScannerApi {
  chooseRomFolder(): Promise<string | null>;
  scanIndexedFolder(folder: string, systemId: string, jobId: string): Promise<ScanReceipt>;
  cancelScan(jobId: string): Promise<boolean>;
  onScanProgress(listener: (update: ScanUpdate) => void): () => void;
}

export interface MetadataApi extends MetadataProviderApi, ArtworkProviderApi, MetadataCatalogueApi {
  searchMetadata(providerId: string, query: string, system: string): Promise<MetadataCandidate[]>;
  applyMetadataCandidate(providerId: string, target: RomTarget, id: string): Promise<GameMetadata>;
  findArtwork(providerId: string, query: CoverLookup): Promise<string | null>;
  searchCovers(providerId: string, system: string, query: string, region?: string): Promise<CoverChoice[]>;
  metadataSave(target: RomTarget, data: GameMetadataInput): Promise<GameMetadata>;
}

/** Compose the desktop bridge from application and plugin capabilities. */
export interface DesktopApi
  extends EnrichmentApi,
    SystemsApi,
    SettingsApi,
    LibraryApi,
    IdentificationApi,
    ScannerApi,
    MetadataApi,
    PluginConfigurationApi,
    ExporterApi {}

/** The bridge used at collection cutover; shared configuration and plugin APIs are unchanged. */
export interface CollectionDesktopApi
  extends CollectionApi,
    SystemsApi,
    SettingsApi,
    MetadataProviderApi,
    MetadataCatalogueApi,
    Pick<MetadataApi, 'searchMetadata'>,
    PluginConfigurationApi,
    ExporterApi {}

export type { CollectionApi } from './contracts/collection-api';
export type DesktopTransportApi = DesktopApi & CollectionDesktopApi;
