import { isExportFolderMapping, type ExportOptions } from '../../contracts/plugins/export';
import { isAbsoluteDirectoryPath, isRecord } from './validation';

export function parseExportOptions(value: unknown): ExportOptions {
  if (!isRecord(value)) {
    throw new Error('Invalid export request.');
  }
  if (
    !isAbsoluteDirectoryPath(value.destination) ||
    (value.source !== null && !isAbsoluteDirectoryPath(value.source)) ||
    typeof value.includeArtwork !== 'boolean' ||
    !isRecord(value.overrides)
  ) {
    throw new Error('Invalid export options.');
  }
  return {
    source: value.source,
    destination: value.destination,
    includeArtwork: value.includeArtwork,
    overrides: parseOverrides(value.overrides)
  };
}

function parseOverrides(input: Record<string, unknown>): Record<string, string> {
  const overrides: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(input)) {
    if (
      ['__proto__', 'constructor', 'prototype'].includes(key) ||
      key.length > 256 ||
      !isExportFolderMapping(value)
    ) {
      throw new Error('Invalid system mapping.');
    }
    overrides[key] = value;
  }
  return overrides;
}

export function parseCollisionSelections(input: unknown): Record<string, string> {
  if (!isRecord(input)) {
    throw new Error('Invalid export collision selections.');
  }
  const selections: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(input)) {
    if (
      !key ||
      key.length > 4096 ||
      key.includes('\0') ||
      ['__proto__', 'constructor', 'prototype'].includes(key) ||
      typeof value !== 'string' ||
      !value ||
      value.length > 256 ||
      value.includes('\0')
    ) {
      throw new Error('Invalid export collision selections.');
    }
    selections[key] = value;
  }
  return selections;
}
