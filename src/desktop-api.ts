import type { CollectionApi } from './contracts/collection-api';
import type {
  AppSettings,
  CacheCleanupReceipt,
  SettingsPatch,
  SettingsSnapshot,
  StorageInfo,
  SystemCatalogueDefinition,
  SystemConfigurationSnapshot
} from './shared';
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

/** The desktop bridge composed from collection and plugin capabilities. */
export interface CollectionDesktopApi
  extends CollectionApi,
    SystemsApi,
    SettingsApi,
    MetadataProviderApi,
    MetadataCatalogueApi,
    PluginConfigurationApi,
    ExporterApi {
  searchMetadata(providerId: string, query: string, system: string): Promise<MetadataCandidate[]>;
}

export type { CollectionApi } from './contracts/collection-api';
