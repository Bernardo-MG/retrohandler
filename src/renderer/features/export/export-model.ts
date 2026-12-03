import type { SystemConfigurationSnapshot } from '../../../shared';
import { isExportFolderMapping, type ExportPlan } from '../../../contracts/plugins/export';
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
        !key.trim() ||
        key.length > 256 ||
        ['__proto__', 'constructor', 'prototype'].includes(key) ||
        !isExportFolderMapping(value)
    )
  ) {
    return null;
  }
  return { ...preferences, overrides };
}

function configuredFolder(
  system: string,
  catalogue: SystemConfigurationSnapshot['catalogue'] | null,
  mappings: Readonly<Partial<Record<string, string>>>
): string {
  const key = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, ' ');
  const exact = catalogue?.systems.find((entry) => entry.id === system.trim().toLowerCase());
  const matches = catalogue?.systems.filter((entry) => key(entry.name) === key(system));
  const resolved = exact ?? (matches?.length === 1 ? matches[0] : undefined);
  const folder = resolved && Object.hasOwn(mappings, resolved.id) ? mappings[resolved.id] : undefined;
  return isExportFolderMapping(folder) ? folder : '';
}

export function mappingRows(
  systems: string[],
  overrides: ExportPreferences['overrides'],
  catalogue: SystemConfigurationSnapshot['catalogue'] | null = null,
  mappings: Readonly<Partial<Record<string, string>>> = {}
) {
  return systems.map((system) => ({
    system,
    folder:
      (Object.hasOwn(overrides, system) ? overrides[system] : undefined) ??
      configuredFolder(system, catalogue, mappings)
  }));
}

export function summarizePlan(plan: ExportPlan) {
  const references = plan.files.filter((file) => file.kind === 'rom').length;
  const writtenFiles = plan.files.filter((file) => file.action === 'create' || file.action === 'update');
  const created = writtenFiles.filter((file) => file.action === 'create').length;
  const reused = plan.files.filter((file) => file.action === 'reuse').length;
  return {
    references,
    created,
    updated: writtenFiles.length - created,
    reused,
    writtenFiles,
    mibToWrite: (plan.bytes / (1024 * 1024)).toFixed(2),
    canGenerate: references > 0 && plan.conflicts.length === 0
  };
}
