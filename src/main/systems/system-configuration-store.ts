import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createDefaultSystemCatalogue } from './default-system-catalogue';
import { SystemCatalogue } from './system-catalogue';
import type { SystemConfigurationSnapshot } from '../../shared';

const MAX_BYTES = 1024 * 1024;
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';

/** Owns the user catalogue independently of application preferences and library data. */
export class SystemConfigurationStore {
  private current = createDefaultSystemCatalogue();
  private warning: string | null = null;
  private writable = true;

  constructor(readonly filePath: string) {
    try {
      const stat = lstatSync(filePath);
      if (!stat.isFile() || stat.size > MAX_BYTES) {
        throw new Error('Invalid system configuration file.');
      }
      const stored: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
      // Discard obsolete fields when loading existing user catalogues.
      if (stored !== null && typeof stored === 'object' && !Array.isArray(stored)) {
        Reflect.deleteProperty(stored, 'additionalFormats');
        const systems = (stored as Record<string, unknown>).systems;
        if (Array.isArray(systems)) {
          for (const system of systems) {
            if (system !== null && typeof system === 'object' && !Array.isArray(system)) {
              Reflect.deleteProperty(system, 'enabled');
            }
          }
        }
      }
      this.current = new SystemCatalogue(stored);
    } catch (error) {
      if (!missing(error)) {
        this.warning = `Could not load system configuration; defaults are in use: ${String(error)}`;
        this.writable = false;
      }
    }
  }

  public catalogue(): SystemCatalogue {
    return this.current;
  }

  public snapshot(): SystemConfigurationSnapshot {
    return { catalogue: this.current.snapshot(), warning: this.warning };
  }

  public save(value: unknown): SystemConfigurationSnapshot {
    return this.commit(new SystemCatalogue(value));
  }

  public reset(): SystemConfigurationSnapshot {
    return this.commit(createDefaultSystemCatalogue());
  }

  private commit(next: SystemCatalogue): SystemConfigurationSnapshot {
    if (!this.writable) {
      throw new Error(this.warning ?? 'System configuration is read-only.');
    }
    const data = JSON.stringify(next.snapshot(), null, 2) + '\n';
    if (Buffer.byteLength(data) > MAX_BYTES) {
      throw new Error('System configuration exceeds the size limit.');
    }
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    try {
      if (!lstatSync(this.filePath).isFile()) {
        throw new Error('System configuration path is not a regular file.');
      }
    } catch (error) {
      if (!missing(error)) {
        throw error;
      }
    }
    const temp = `${this.filePath}.tmp-${randomUUID()}`;
    try {
      const fd = openSync(temp, 'wx', 0o600);
      try {
        writeFileSync(fd, data, 'utf8');
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(temp, this.filePath);
      this.current = next;
      this.warning = null;
      return this.snapshot();
    } finally {
      rmSync(temp, { force: true });
    }
  }
}
