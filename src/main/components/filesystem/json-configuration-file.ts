import { randomUUID } from 'node:crypto';
import {
  closeSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import path from 'node:path';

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
  mkdirSync(path.dirname(file), { recursive: true });
  assertConfigurationDirectory(file);
  try {
    if (!lstatSync(file).isFile()) {
      throw new Error('Configuration path is not a regular file.');
    }
  } catch (error) {
    if (!isMissingConfiguration(error)) {
      throw error;
    }
  }
  const temporary = `${file}.tmp-${randomUUID()}`;
  try {
    const fd = openSync(temporary, 'wx', 0o600);
    try {
      writeFileSync(fd, data, 'utf8');
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}
