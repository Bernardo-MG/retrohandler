import type {
  MappingConfigurationSnapshot,
  MappingValueKind
} from '../../../contracts/plugins/configuration';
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
    private readonly store: PluginConfigurationStore<MappingValuesByKind[K]>
  ) {}

  public snapshot(): MappingConfigurationSnapshot {
    return this.result(this.store.snapshot());
  }

  public save(value: unknown): MappingConfigurationSnapshot {
    return this.result(this.store.saveInput(value));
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
