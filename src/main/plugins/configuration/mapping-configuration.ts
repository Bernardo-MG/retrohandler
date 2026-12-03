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

type TypedMappingSnapshot<K extends MappingValueKind> = MappingConfigurationSnapshot & {
  kind: K;
  mappings: MappingValuesByKind[K];
};

export class MappingConfiguration<K extends MappingValueKind>
  implements PluginConfiguration<TypedMappingSnapshot<K>>
{
  constructor(
    public readonly id: string,
    public readonly name: string,
    private readonly kind: K,
    private readonly label: string,
    private readonly store: PluginConfigurationStore<MappingValuesByKind[K]>
  ) {}

  public snapshot(): TypedMappingSnapshot<K> {
    return this.result(this.store.snapshot());
  }

  public save(value: unknown): TypedMappingSnapshot<K> {
    return this.result(this.store.save(value));
  }

  public reset(): TypedMappingSnapshot<K> {
    return this.result(this.store.reset());
  }

  private result(mappings: MappingValuesByKind[K]): TypedMappingSnapshot<K> {
    return {
      pluginId: this.id,
      kind: this.kind,
      label: this.label,
      mappings,
      warning: this.store.warning
    };
  }
}
