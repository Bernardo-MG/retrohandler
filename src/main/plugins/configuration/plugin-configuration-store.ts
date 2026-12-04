import { JsonConfigurationFile } from '../../components/filesystem/json-configuration-file';

/** Persistence is generic; the owning integration supplies its validation contract. */
export class PluginConfigurationStore<T> {
  private current: T;
  private readonly defaults: T;
  public readonly warning: string | null;

  constructor(
    private readonly file: JsonConfigurationFile,
    defaults: T,
    private readonly validate: (value: unknown) => T
  ) {
    this.defaults = validate(defaults);
    this.current = this.defaults;
    try {
      this.current = validate(file.read());
      this.warning = null;
    } catch (error) {
      this.warning = JsonConfigurationFile.isMissing(error)
        ? null
        : `Could not load ${file.filePath}: ${String(error)}`;
    }
  }

  public snapshot(): T {
    return this.current;
  }

  /** Validate untrusted configuration input before writing typed state. */
  public save(value: unknown): T {
    if (this.warning) {
      throw new Error(this.warning);
    }
    const next = this.validate(value);
    this.file.write(next);
    this.current = next;
    return next;
  }

  public reset(): T {
    return this.save(this.defaults);
  }
}
