export type PluginMappingKind = 'single' | 'multiple';
export type PluginMappings = Readonly<Record<string, string | readonly string[]>>;

export interface ExporterInfo {
  id: string;
  name: string;
  configurable: boolean;
}

export interface MetadataProviderInfo {
  id: string;
  name: string;
}

export interface ArtworkProviderInfo {
  id: string;
  name: string;
}

export interface PluginConfigurationInfo {
  id: string;
  name: string;
}

export interface PluginConfigurationSnapshot {
  pluginId: string;
  kind: PluginMappingKind;
  label: string;
  mappings: PluginMappings;
  warning: string | null;
}

export interface PluginApi {
  listPluginConfigurations(): Promise<PluginConfigurationInfo[]>;
  listExporters(): Promise<ExporterInfo[]>;
  listMetadataProviders(): Promise<MetadataProviderInfo[]>;
  listArtworkProviders(): Promise<ArtworkProviderInfo[]>;
  getPluginConfiguration(id: string): Promise<PluginConfigurationSnapshot>;
  savePluginConfiguration(id: string, mappings: PluginMappings): Promise<PluginConfigurationSnapshot>;
  resetPluginConfiguration(id: string): Promise<PluginConfigurationSnapshot>;
}
