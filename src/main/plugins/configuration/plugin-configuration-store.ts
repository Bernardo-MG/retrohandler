import {
  isMissingConfiguration,
  readConfiguration,
  writeConfiguration
} from '../../components/filesystem/json-configuration-file';

const MAX_BYTES = 1024 * 1024;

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
      this.current = validate(readConfiguration(filePath, MAX_BYTES));
      this.warning = null;
    } catch (error) {
      this.warning = isMissingConfiguration(error) ? null : `Could not load ${filePath}: ${String(error)}`;
    }
  }

  public snapshot(): T {
    return this.current;
  }

  public save(value: T): T {
    return this.saveInput(value);
  }

  /** Validate untrusted configuration input before writing typed state. */
  public saveInput(value: unknown): T {
    if (this.warning) {
      throw new Error(this.warning);
    }
    const next = this.validate(value);
    writeConfiguration(this.filePath, next, MAX_BYTES);
    this.current = next;
    return next;
  }

  public reset(): T {
    return this.save(this.defaults);
  }
}
