import type { LibraryApi } from './contracts/library-api';
import type { AppSettings, SettingsPatch, SettingsSnapshot } from './contracts/settings';
import type { CacheCleanupReceipt, StorageInfo } from './contracts/storage';
import type { SystemCatalogueDefinition, SystemConfigurationSnapshot } from './contracts/systems';
import type { MetadataCandidate, MetadataProviderApi } from './contracts/plugins/metadata';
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

/** The desktop bridge composed from library and plugin capabilities. */
export interface DesktopApi
  extends LibraryApi,
    SystemsApi,
    SettingsApi,
    MetadataProviderApi,
    MetadataCatalogueApi,
    PluginConfigurationApi,
    ExporterApi {
  searchMetadata(providerId: string, query: string, system: string): Promise<MetadataCandidate[]>;
}

export type { LibraryApi } from './contracts/library-api';
