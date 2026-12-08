import type { SystemConfigurationSnapshot } from '../../../shared';
import { isSystemId } from '../../../contracts/system-id';
import { systemName } from '../../utils/system-name';
import { isExportFolderMapping } from '../../../contracts/plugins/export';
import type { ExportPreferences } from '../../../contracts/settings';

export function normalizedOverrides(overrides: ExportPreferences['overrides']): Record<string, string> {
  return Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== ''));
}

/** Do not persist incomplete mapping edits. The backend still validates every export. */
export function validPreferences(preferences: ExportPreferences): ExportPreferences | null {
  const overrides = normalizedOverrides(preferences.overrides);
  if (
    Object.entries(overrides).some(
      ([key, value]) =>
        !isSystemId(key) ||
        !isExportFolderMapping(value)
    )
  ) {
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
    const configured = catalogue?.systems.some(({ id }) => id === systemId) && Object.hasOwn(mappings, systemId)
      ? mappings[systemId]
      : undefined;
    return {
      systemId,
      name: systemName(catalogue?.systems ?? [], systemId),
      folder: (Object.hasOwn(overrides, systemId) ? overrides[systemId] : undefined) ??
        (isExportFolderMapping(configured) ? configured : '')
    };
  });
}
