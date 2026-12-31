import type { LibraryApi } from './library/library-api';
import type { AppSettings, SettingsPatch, SettingsSnapshot } from './settings/settings';
import type { ArtworkCleanupResult, StorageInfo } from './settings/storage';
import type { SystemCatalogueDefinition, SystemConfigurationSnapshot } from './systems';
import type { MetadataCandidate, MetadataProviderApi } from './plugins/metadata';
import type { PluginDiscoveryApi } from './plugins/plugin-info';
import type { PluginConfigurationApi } from './plugins/configuration';
import type { ExporterApi } from './plugins/export';
import type { MetadataCatalogueApi } from './plugins/metadata-catalogue';

export interface SystemsApi {
  getSystemConfiguration(): Promise<SystemConfigurationSnapshot>;
  saveSystemConfiguration(catalogue: SystemCatalogueDefinition): Promise<SystemConfigurationSnapshot>;
  resetSystemConfiguration(): Promise<SystemConfigurationSnapshot>;
}

export interface SettingsApi {
  getSettings(): Promise<SettingsSnapshot>;
  saveSettings(patch: SettingsPatch): Promise<AppSettings>;
  resetSettings(): Promise<AppSettings>;
  openStorageFolder(): Promise<void>;
  getStorageInfo(): Promise<StorageInfo>;
  cleanupArtworkCache(): Promise<ArtworkCleanupResult>;
}

/** The desktop bridge composed from library and plugin capabilities. */
export interface DesktopApi
  extends LibraryApi,
    SystemsApi,
    SettingsApi,
    MetadataProviderApi,
    MetadataCatalogueApi,
    PluginConfigurationApi,
    PluginDiscoveryApi,
    ExporterApi {
  searchMetadata(
    providerId: string,
    query: string,
    system: string,
    jobId?: string
  ): Promise<MetadataCandidate[]>;
}

export type { LibraryApi } from './library/library-api';
