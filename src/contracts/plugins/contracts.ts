import type { RegistryIdentity } from '../registry-identity';

export interface ExporterInfo extends RegistryIdentity {
  configurable: boolean;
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
  listPluginConfigurations(): Promise<RegistryIdentity[]>;
  listExporters(): Promise<ExporterInfo[]>;
  listMetadataProviders(): Promise<RegistryIdentity[]>;
  listArtworkProviders(): Promise<RegistryIdentity[]>;
  getPluginConfiguration(id: string): Promise<MappingConfigurationSnapshot>;
  savePluginConfiguration(id: string, mappings: PluginMappings): Promise<MappingConfigurationSnapshot>;
  resetPluginConfiguration(id: string): Promise<MappingConfigurationSnapshot>;
}
