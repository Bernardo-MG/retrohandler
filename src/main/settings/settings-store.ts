import { lstatSync, readFileSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { AppSettings, SettingsSnapshot } from '../../shared';
import { defaultSettings } from '../../settings/default-settings';
import { writeAtomicFile } from '../components/filesystem/atomic-file-writer';
import { validateSettings, validateSettingsPatch, validateWindowPreferences } from './settings-validation';

const MAX_SETTINGS_BYTES = 1024 * 1024;

/** The main process owns all settings writes. Synchronous, small transactions ensure
 * an export or window update cannot overwrite a concurrent library preference. */
export class SettingsStore {
  private current = defaultSettings();
  private warning: string | null = null;
  private writable = true;

  constructor(readonly filePath: string) {
    try {
      const stat = lstatSync(filePath);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error('Settings path is not a regular file.');
      }
      const raw = stat.size > MAX_SETTINGS_BYTES ? null : readFileSync(filePath, 'utf8');
      try {
        if (raw === null) {
          throw new Error('Settings file is too large.');
        }
        const decoded: unknown = JSON.parse(raw);
        // An older application must not overwrite a newer settings schema.
        if (
          decoded &&
          typeof decoded === 'object' &&
          'version' in decoded &&
          typeof decoded.version === 'number' &&
          decoded.version > 1
        ) {
          this.writable = false;
          this.warning =
            'Settings were created by a newer RetroHandler version. Preferences are read-only in this version.';
          return;
        }
        this.current = validateSettings(decoded);
      } catch {
        const backup = `${filePath}.corrupt-${randomUUID()}.bak`;
        renameSync(filePath, backup);
        this.warning = `Invalid settings were backed up to ${backup}. Defaults have been restored.`;
      }
    } catch (error) {
      if (!this.isMissing(error)) {
        this.writable = false;
        this.warning = `Could not load settings; defaults are in use and settings writes are disabled: ${String(error)}`;
      }
    }
  }
  public snapshot(): SettingsSnapshot {
    return { settings: structuredClone(this.current), warning: this.warning };
  }
  public update(value: unknown): AppSettings {
    return this.commit({ ...this.current, ...validateSettingsPatch(value) });
  }
  public saveWindow(value: unknown): AppSettings {
    return this.commit({ ...this.current, window: validateWindowPreferences(value) });
  }
  public reset(): AppSettings {
    return this.commit(defaultSettings(), true);
  }

  private commit(next: AppSettings, force = false): AppSettings {
    if (!this.writable) {
      throw new Error(this.warning ?? 'Settings are read-only.');
    }
    const data = JSON.stringify(next, null, 2) + '\n';
    if (Buffer.byteLength(data) > MAX_SETTINGS_BYTES) {
      throw new Error('Settings exceed the size limit.');
    }
    if (!force && JSON.stringify(next) === JSON.stringify(this.current)) {
      return structuredClone(this.current);
    }
    writeAtomicFile(this.filePath, data);
    this.current = next;
    this.warning = null;
    return structuredClone(this.current);
  }

  private isMissing(error: unknown): boolean {
    return (error as NodeJS.ErrnoException)?.code === 'ENOENT';
  }
}
