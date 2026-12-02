export type PluginCapability = 'metadata' | 'artwork' | 'export';
export type PluginMappingKind = 'single' | 'multiple';
export type PluginMappings = Readonly<Record<string, string | readonly string[]>>;

/** Actions are advertised by plugins; the renderer never executes arbitrary commands or paths. */
export interface PluginActionInfo {
  id: string;
  label: string;
  description: string;
}

export interface PluginActionProgress {
  jobId: string;
  message: string;
}

export interface PluginActionResult {
  message: string;
}

export interface ExporterInfo {
  id: string;
  name: string;
  configurable: boolean;
}

export interface MetadataProviderInfo {
  id: string;
  name: string;
  actions?: PluginActionInfo[];
}

export interface ArtworkProviderInfo {
  id: string;
  name: string;
}

export interface PluginInfo {
  id: string;
  name: string;
  capabilities: PluginCapability[];
  configurable: boolean;
  actions?: PluginActionInfo[];
}

export interface PluginConfigurationSnapshot {
  pluginId: string;
  kind: PluginMappingKind;
  label: string;
  mappings: PluginMappings;
  warning: string | null;
}

export interface PluginApi {
  listPlugins(): Promise<PluginInfo[]>;
  listExporters(): Promise<ExporterInfo[]>;
  listMetadataProviders(): Promise<MetadataProviderInfo[]>;
  listArtworkProviders(): Promise<ArtworkProviderInfo[]>;
  runPluginAction(pluginId: string, actionId: string, jobId: string): Promise<PluginActionResult | null>;
  cancelPluginAction(jobId: string): Promise<boolean>;
  onPluginActionProgress(listener: (update: PluginActionProgress) => void): () => void;
  getPluginConfiguration(id: string): Promise<PluginConfigurationSnapshot>;
  savePluginConfiguration(id: string, mappings: PluginMappings): Promise<PluginConfigurationSnapshot>;
  resetPluginConfiguration(id: string): Promise<PluginConfigurationSnapshot>;
}
