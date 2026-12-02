import type { PluginConfigurationSnapshot, PluginMappings } from '../../contracts/plugins/contracts';
import type { PluginConfigurationStore } from './plugin-configuration-store';

/** Configuration boundary: the selected registration owns validation and typed persistence. */
export interface PluginConfiguration {
  readonly id: string;
  readonly name: string;
  snapshot(): PluginConfigurationSnapshot;
  save(value: unknown): PluginConfigurationSnapshot;
  reset(): PluginConfigurationSnapshot;
}

type MappingKind<T extends PluginMappings> = T extends Readonly<Record<string, string>>
  ? 'single'
  : 'multiple';

export class MappingConfiguration<T extends PluginMappings> implements PluginConfiguration {
  constructor(
    public readonly id: string,
    public readonly name: string,
    private readonly kind: MappingKind<T>,
    private readonly label: string,
    private readonly store: PluginConfigurationStore<T>,
    private readonly validate: (value: unknown) => T
  ) {}

  public snapshot(): PluginConfigurationSnapshot {
    return this.result(this.store.snapshot());
  }

  public save(value: unknown): PluginConfigurationSnapshot {
    if (this.store.warning) {
      throw new Error(this.store.warning);
    }
    return this.result(this.store.save(this.validate(value)));
  }

  public reset(): PluginConfigurationSnapshot {
    return this.result(this.store.reset());
  }

  private result(mappings: T): PluginConfigurationSnapshot {
    return {
      pluginId: this.id,
      kind: this.kind,
      label: this.label,
      mappings,
      warning: this.store.warning
    };
  }
}
