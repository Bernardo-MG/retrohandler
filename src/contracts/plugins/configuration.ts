import type { RegistryIdentity } from '../registry-identity';

export interface PluginConfigurationSnapshot {
  pluginId: string;
  warning: string | null;
}

/** Mapping-specific editor contract. Other configurations need not contain mappings. */
type MappingValueByKind = {
  string: string;
  'string-array': readonly string[];
};

export type MappingValueKind = keyof MappingValueByKind;
export type PluginMappings<K extends MappingValueKind = MappingValueKind> = Readonly<
  Record<string, MappingValueByKind[K]>
>;

export interface MappingConfigurationSnapshot<
  K extends MappingValueKind = MappingValueKind
> extends PluginConfigurationSnapshot {
  kind: K;
  label: string;
  mappings: PluginMappings<K>;
}

export interface PluginConfigurationApi {
  listPluginConfigurations(): Promise<RegistryIdentity[]>;
  getPluginConfiguration(id: string): Promise<MappingConfigurationSnapshot>;
  savePluginConfiguration(id: string, mappings: PluginMappings): Promise<MappingConfigurationSnapshot>;
  resetPluginConfiguration(id: string): Promise<MappingConfigurationSnapshot>;
}
