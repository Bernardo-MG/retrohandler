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
  warning: string | null;
}

/** Mapping-specific editor contract. Other configurations need not contain mappings. */
export type MappingValueKind = 'string' | 'string-array';
export type PluginMappings = Readonly<Record<string, string | readonly string[]>>;

export interface MappingConfigurationSnapshot extends PluginConfigurationSnapshot {
  kind: MappingValueKind;
  label: string;
  mappings: PluginMappings;
}

export interface PluginApi {
  listPluginConfigurations(): Promise<PluginConfigurationInfo[]>;
  listExporters(): Promise<ExporterInfo[]>;
  listMetadataProviders(): Promise<MetadataProviderInfo[]>;
  listArtworkProviders(): Promise<ArtworkProviderInfo[]>;
  getPluginConfiguration(id: string): Promise<MappingConfigurationSnapshot>;
  savePluginConfiguration(id: string, mappings: PluginMappings): Promise<MappingConfigurationSnapshot>;
  resetPluginConfiguration(id: string): Promise<MappingConfigurationSnapshot>;
}
