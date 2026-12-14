import path from 'node:path';
import { isRegistryId } from '../components/registry';
import { isText } from '../../contracts/validation';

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
