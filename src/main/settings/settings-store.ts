import { renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { AppSettings, SettingsSnapshot } from '../../contracts/settings/settings';
import { defaultSettings } from '../../contracts/settings/default-settings';
import { JsonConfigurationFile } from '../components/filesystem/json-configuration-file';
import { validateSettings, validateSettingsPatch, validateWindowPreferences } from './settings-validation';

/** The main process owns all settings writes. Synchronous, small transactions ensure
 * an export or window update cannot overwrite a concurrent library preference. */
export class SettingsStore {

  public get filePath(): string {
    return this.file.filePath;
  }

  private current = defaultSettings();
  private warning: string | null = null;
  private readonly writable: boolean = true;

  constructor(private readonly file: JsonConfigurationFile) {
    try {
      let decoded: unknown;
      try {
        decoded = file.read();
      } catch (error) {
        if (!(error instanceof SyntaxError || error instanceof RangeError)) {
          throw error;
        }
        this.backupInvalidSettings();
        return;
      }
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
      try {
        this.current = validateSettings(decoded);
      } catch {
        this.backupInvalidSettings();
      }
    } catch (error) {
      if (!JsonConfigurationFile.isMissing(error)) {
        this.writable = false;
        this.warning = `Could not load settings; defaults are in use and settings writes are disabled: ${String(error)}`;
      }
    }
  }

  // Public methods

  public reset(): AppSettings {
    return this.commit(defaultSettings(), true);
  }

  public saveWindow(value: unknown): AppSettings {
    return this.commit({ ...this.current, window: validateWindowPreferences(value) });
  }

  public snapshot(): SettingsSnapshot {
    return { settings: structuredClone(this.current), warning: this.warning };
  }

  public update(value: unknown): AppSettings {
    return this.commit({ ...this.current, ...validateSettingsPatch(value) });
  }

  // Private methods

  private backupInvalidSettings(): void {
    const backup = `${this.filePath}.corrupt-${randomUUID()}.bak`;
    renameSync(this.filePath, backup);
    this.warning = `Invalid settings were backed up to ${backup}. Defaults have been restored.`;
  }

  private commit(next: AppSettings, force = false): AppSettings {
    if (!this.writable) {
      throw new Error(this.warning ?? 'Settings are read-only.');
    }
    if (!force && JSON.stringify(next) === JSON.stringify(this.current)) {
      return structuredClone(this.current);
    }
    this.file.write(next);
    this.current = next;
    this.warning = null;
    return structuredClone(this.current);
  }

}
