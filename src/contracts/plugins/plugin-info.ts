import type { RegistryIdentity } from '../registry-identity';

export type PluginCapability = 'metadata' | 'artwork' | 'export' | 'metadata-catalogue';

export interface PluginInfo extends RegistryIdentity {
  readonly description: string;
  readonly capabilities: readonly PluginCapability[];
  readonly configurable: boolean;
}

export interface PluginDiscoveryApi {
  listPlugins(): Promise<PluginInfo[]>;
}
