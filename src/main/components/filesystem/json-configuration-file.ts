import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { writeAtomicFile } from './atomic-file-writer';

export const isMissingConfiguration = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException)?.code === 'ENOENT';

function assertConfigurationDirectory(file: string): void {
  if (!lstatSync(path.dirname(file)).isDirectory()) {
    throw new Error('Configuration directory is not a regular directory.');
  }
}

export function readConfiguration(file: string, maxBytes: number): unknown {
  assertConfigurationDirectory(file);
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > maxBytes) {
    throw new Error('Invalid configuration file.');
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function writeConfiguration(file: string, value: unknown, maxBytes: number): void {
  const data = JSON.stringify(value, null, 2) + '\n';
  if (Buffer.byteLength(data) > maxBytes) {
    throw new Error('Configuration exceeds the size limit.');
  }
  writeAtomicFile(file, data);
}
