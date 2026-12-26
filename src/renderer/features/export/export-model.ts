import type { SystemConfigurationSnapshot } from '../../../contracts/systems';
import { systemName } from '../../utils/system-name';
import { isExportMappingValue, isExportMappings } from '../../../contracts/plugins/export';
import type { ExportPreferences } from '../../../contracts/settings/settings';

export function normalizedOverrides(overrides: ExportPreferences['overrides']): Record<string, string> {
  return Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== ''));
}

/** Do not persist empty or invalid transport values. Exporters validate their own mappings. */
export function validPreferences(preferences: ExportPreferences): ExportPreferences | null {
  const overrides = normalizedOverrides(preferences.overrides);
  if (!isExportMappings(overrides)) {
    return null;
  }
  return { ...preferences, overrides };
}

export function mappingRows(
  systems: string[],
  overrides: ExportPreferences['overrides'],
  catalogue: SystemConfigurationSnapshot['catalogue'] | null = null,
  mappings: Readonly<Partial<Record<string, string>>> = {}
) {
  return systems.map((systemId) => {
    const configured =
      catalogue?.systems.some(({ id }) => id === systemId) && Object.hasOwn(mappings, systemId)
        ? mappings[systemId]
        : undefined;
    return {
      systemId,
      name: systemName(catalogue?.systems ?? [], systemId),
      folder:
        (Object.hasOwn(overrides, systemId) ? overrides[systemId] : undefined) ??
        (isExportMappingValue(configured) ? configured : '')
    };
  });
}
