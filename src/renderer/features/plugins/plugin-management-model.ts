import type {
  ArtworkProviderInfo,
  ExporterInfo,
  MetadataProviderInfo,
  PluginConfigurationInfo,
  MappingValueKind,
  PluginMappings
} from '../../../contracts/plugins/contracts';

type PluginCapability = 'metadata' | 'artwork' | 'export';

/** A presentation-only row, never a backend registration or transport contract. */
export interface ManagedPluginInfo {
  id: string;
  name: string;
  capabilities: PluginCapability[];
  configurable: boolean;
}

export function managedPlugins(
  metadata: readonly MetadataProviderInfo[],
  artwork: readonly ArtworkProviderInfo[],
  exporters: readonly ExporterInfo[],
  configurations: readonly PluginConfigurationInfo[]
): ManagedPluginInfo[] {
  const configurableIds = new Set(configurations.map(({ id }) => id));
  const plugins = new Map<string, ManagedPluginInfo>();
  function include(entries: readonly PluginConfigurationInfo[], capability: PluginCapability): void {
    for (const { id, name } of entries) {
      const existing = plugins.get(id);
      if (existing) {
        existing.capabilities.push(capability);
      } else {
        plugins.set(id, { id, name, capabilities: [capability], configurable: configurableIds.has(id) });
      }
    }
  }
  include(metadata, 'metadata');
  include(artwork, 'artwork');
  include(exporters, 'export');
  for (const { id, name } of configurations) {
    if (!plugins.has(id)) {
      plugins.set(id, { id, name, capabilities: [], configurable: true });
    }
  }
  return [...plugins.values()];
}

export interface MappingRow {
  key: number;
  systemId: string;
  value: string;
}

const capabilityNames: Record<PluginCapability, string> = {
  metadata: 'Metadata provider',
  artwork: 'Artwork provider',
  export: 'Exporter'
};

export function capabilityLabel(capability: PluginCapability): string {
  return capabilityNames[capability];
}

export function mappingRows(mappings: PluginMappings): MappingRow[] {
  return Object.entries(mappings).map(([systemId, value], key) => ({
    key,
    systemId,
    value: typeof value === 'string' ? value : value.join('\n')
  }));
}

export function mappingValues(rows: readonly MappingRow[], kind: MappingValueKind): PluginMappings {
  const values: Record<string, string | readonly string[]> = Object.create(null);
  for (const row of rows) {
    const id = row.systemId.trim();
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || ['constructor', 'prototype'].includes(id)) {
      throw new Error(`Invalid system ID: ${id || '(empty)'}.`);
    }
    if (Object.hasOwn(values, id)) {
      throw new Error(`Duplicate system ID: ${id}.`);
    }
    if (kind === 'string-array') {
      values[id] = row.value
        .split(/\r?\n/)
        .map((value) => value.trim())
        .filter(Boolean);
    } else {
      const value = row.value.trim();
      if (!value) {
        throw new Error(`Missing mapping for system: ${id}.`);
      }
      values[id] = value;
    }
  }
  return values;
}

export function mappingsChanged(rows: readonly MappingRow[], saved: PluginMappings): boolean {
  return (
    JSON.stringify(rows.map(({ systemId, value }) => [systemId, value])) !==
    JSON.stringify(mappingRows(saved).map(({ systemId, value }) => [systemId, value]))
  );
}
