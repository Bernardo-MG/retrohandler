import type { SystemConfigurationSnapshot } from '../../contracts/systems';
import { JsonConfigurationFile } from '../components/filesystem/json-configuration-file';
import { createDefaultSystemCatalogue } from './default-system-catalogue';
import { SystemCatalogue } from './system-catalogue';

/** Owns the user catalogue independently of application preferences and library data. */
export class SystemConfigurationStore {

  private current = createDefaultSystemCatalogue();
  private warning: string | null = null;
  private readonly writable: boolean = true;

  constructor(private readonly file: JsonConfigurationFile) {
    try {
      this.current = new SystemCatalogue(file.read());
    } catch (error) {
      if (!JsonConfigurationFile.isMissing(error)) {
        this.warning = `Could not load system configuration; defaults are in use: ${String(error)}`;
        this.writable = false;
      }
    }
  }

  // Public methods

  public catalogue(): SystemCatalogue {
    return this.current;
  }

  public reset(): SystemConfigurationSnapshot {
    return this.commit(createDefaultSystemCatalogue());
  }

  public save(value: unknown): SystemConfigurationSnapshot {
    return this.commit(new SystemCatalogue(value));
  }

  public snapshot(): SystemConfigurationSnapshot {
    return { catalogue: this.current.snapshot(), warning: this.warning };
  }

  // Private methods

  private commit(next: SystemCatalogue): SystemConfigurationSnapshot {
    if (!this.writable) {
      throw new Error(this.warning ?? 'System configuration is read-only.');
    }
    this.file.write(next.snapshot());
    this.current = next;
    this.warning = null;
    return this.snapshot();
  }

}
