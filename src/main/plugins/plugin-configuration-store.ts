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

const MAX_BYTES = 1024 * 1024;
export const isMissingConfiguration = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException)?.code === 'ENOENT';

function assertConfigurationDirectory(file: string): void {
  if (!lstatSync(path.dirname(file)).isDirectory()) {
    throw new Error('Configuration directory is not a regular directory.');
  }
}

export function readConfiguration(file: string): unknown {
  assertConfigurationDirectory(file);
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > MAX_BYTES) {
    throw new Error('Invalid configuration file.');
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function writeConfiguration(file: string, value: unknown): void {
  const data = JSON.stringify(value, null, 2) + '\n';
  if (Buffer.byteLength(data) > MAX_BYTES) {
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

/** Persistence is generic; the owning integration supplies its validation contract. */
export class PluginConfigurationStore<T> {
  private current: T;
  private readonly defaults: T;
  public readonly warning: string | null;

  constructor(
    public readonly filePath: string,
    defaults: unknown,
    private readonly validate: (value: unknown) => T
  ) {
    this.defaults = validate(defaults);
    this.current = this.defaults;
    try {
      this.current = validate(readConfiguration(filePath));
      this.warning = null;
    } catch (error) {
      this.warning = isMissingConfiguration(error) ? null : `Could not load ${filePath}: ${String(error)}`;
    }
  }

  public snapshot(): T {
    return this.current;
  }

  public save(value: unknown): T {
    if (this.warning) {
      throw new Error(this.warning);
    }
    const next = this.validate(value);
    writeConfiguration(this.filePath, next);
    this.current = next;
    return next;
  }

  public reset(): T {
    return this.save(this.defaults);
  }
}

export function mappingRecord<T>(
  value: unknown,
  validate: (value: unknown) => T
): Readonly<Record<string, T>> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  ) {
    throw new Error('Invalid system mappings.');
  }
  const result: Record<string, T> = Object.create(null);
  for (const [id, entry] of Object.entries(value)) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || ['constructor', 'prototype', '__proto__'].includes(id)) {
      throw new Error('Invalid mapping system ID.');
    }
    result[id] = validate(entry);
  }
  return Object.freeze(result);
}
