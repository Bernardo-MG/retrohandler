import path from 'node:path';
import { isRegistryId } from '../components/registry';
import { isText, isIntegerInRange } from '../../contracts/validation';

export function isJobId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
}

export function isAbsoluteDirectoryPath(value: unknown): value is string {
  return isText(value, 4096) && path.isAbsolute(value) && !value.includes('\0');
}

export function parseRegistryId(value: unknown): string {
  if (!isRegistryId(value)) {
    throw new Error('Invalid registry ID.');
  }
  return value;
}

import { isRomId } from '../../domain/model/rom-identity';
import { isSystemId } from '../../domain/model/system-identity';

export function parseRomId(value: unknown): string {
  if (!isRomId(value)) {
    throw new Error('Invalid ROM ID.');
  }
  return value;
}

export function parseRecordId(value: unknown): number {
  if (!isIntegerInRange(value, 1, Number.MAX_SAFE_INTEGER)) {
    throw new Error('Invalid record ID.');
  }
  return value;
}

export function parseSystemId(value: unknown): string {
  if (!isSystemId(value)) {
    throw new Error('Invalid system ID.');
  }
  return value;
}

export function parseJobId(value: unknown): string {
  if (!isJobId(value)) {
    throw new Error('Invalid library job ID.');
  }
  return value;
}
