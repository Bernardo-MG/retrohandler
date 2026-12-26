import { isExportMappings, type ExportOptions } from '../../contracts/plugins/export';
import { isSystemId } from '../../domain/model/system-identity';
import { isRecord } from '../../contracts/validation';
import { isAbsoluteDirectoryPath } from '../ipc/validation';

export function parseExportOptions(value: unknown): ExportOptions {
  if (!isRecord(value)) {
    throw new Error('Invalid export request.');
  }
  if (
    !isAbsoluteDirectoryPath(value.destination) ||
    (value.systemId !== null && !isSystemId(value.systemId)) ||
    typeof value.includeArtwork !== 'boolean' ||
    !isRecord(value.overrides)
  ) {
    throw new Error('Invalid export options.');
  }
  return {
    systemId: value.systemId,
    destination: value.destination,
    includeArtwork: value.includeArtwork,
    overrides: parseOverrides(value.overrides)
  };
}

function parseOverrides(input: Record<string, unknown>): Record<string, string> {
  const overrides: Record<string, unknown> = Object.assign(Object.create(null), input);
  if (!isExportMappings(overrides)) {
    throw new Error('Invalid system mapping.');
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
