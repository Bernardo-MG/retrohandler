import type { MappingConfigurationSnapshot, MappingValueKind } from '../../contracts/plugins/contracts';
import type { PluginConfiguration } from './plugin-configuration';
import type { PluginConfigurationStore } from './plugin-configuration-store';

type MappingValuesByKind = {
  string: Readonly<Record<string, string>>;
  'string-array': Readonly<Record<string, readonly string[]>>;
};

export class MappingConfiguration<K extends MappingValueKind>
  implements PluginConfiguration<MappingConfigurationSnapshot>
{
  constructor(
    public readonly id: string,
    public readonly name: string,
    private readonly kind: K,
    private readonly label: string,
    private readonly store: PluginConfigurationStore<MappingValuesByKind[K]>,
    private readonly validate: (value: unknown) => MappingValuesByKind[K]
  ) {}

  public snapshot(): MappingConfigurationSnapshot {
    return this.result(this.store.snapshot());
  }

  public save(value: unknown): MappingConfigurationSnapshot {
    if (this.store.warning) {
      throw new Error(this.store.warning);
    }
    return this.result(this.store.save(this.validate(value)));
  }

  public reset(): MappingConfigurationSnapshot {
    return this.result(this.store.reset());
  }

  private result(mappings: MappingValuesByKind[K]): MappingConfigurationSnapshot {
    return {
      pluginId: this.id,
      kind: this.kind,
      label: this.label,
      mappings,
      warning: this.store.warning
    };
  }
}
