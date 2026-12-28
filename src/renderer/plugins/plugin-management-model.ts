import { isSystemId } from '../../domain/model/system-identity';
import type { MappingValueKind, PluginMappings } from '../../contracts/plugins/configuration';
import type { PluginCapability } from '../../contracts/plugins/plugin-info';

export interface MappingRow {
  key: number;
  systemId: string;
  value: string;
}

const capabilityNames: Record<PluginCapability, string> = {
  metadata: 'Metadata provider',
  artwork: 'Artwork provider',
  export: 'Exporter',
  'metadata-catalogue': 'Metadata catalogue'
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
    if (!isSystemId(id)) {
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
