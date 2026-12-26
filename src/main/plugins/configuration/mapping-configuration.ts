import { isSystemId } from '../../../domain/model/system-identity';
import type {
  MappingConfigurationSnapshot,
  MappingValueKind,
  PluginMappings
} from '../../../contracts/plugins/configuration';
import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { PluginConfiguration } from './plugin-configuration';
import { JsonConfigurationFile } from '../../components/filesystem/json-configuration-file';

export interface MappingDefinition<K extends MappingValueKind> extends RegistryIdentity {
  readonly kind: K;
  readonly label: string;
  readonly defaults: PluginMappings<K>;
  readonly validateValue: (value: unknown) => PluginMappings<K>[string];
}

export class MappingConfiguration<K extends MappingValueKind>
  implements PluginConfiguration<MappingConfigurationSnapshot<K>>
{

  private readonly defaults: PluginMappings<K>;
  public readonly id: string;
  public readonly name: string;
  private readonly warning: string | null;

  public get mappings(): PluginMappings<K> {
    return this.current;
  }

  private current: PluginMappings<K>;

  constructor(
    private readonly file: JsonConfigurationFile,
    private readonly definition: MappingDefinition<K>
  ) {
    this.id = definition.id;
    this.name = definition.name;
    this.defaults = this.validateRecord(definition.defaults);
    this.current = this.defaults;
    try {
      this.current = this.validateRecord(file.read());
      this.warning = null;
    } catch (error) {
      this.warning = JsonConfigurationFile.isMissing(error)
        ? null
        : `Could not load ${file.filePath}: ${String(error)}`;
    }
  }

  // Public methods

  public reset(): MappingConfigurationSnapshot<K> {
    return this.save(this.defaults);
  }

  public save(value: unknown): MappingConfigurationSnapshot<K> {
    if (this.warning) {
      throw new Error(this.warning);
    }
    const next = this.validateRecord(value);
    this.file.write(next);
    this.current = next;
    return this.snapshot();
  }

  public snapshot(): MappingConfigurationSnapshot<K> {
    return {
      pluginId: this.id,
      kind: this.definition.kind,
      label: this.definition.label,
      mappings: this.mappings,
      warning: this.warning
    };
  }

  // Private methods

  private validateRecord(value: unknown): PluginMappings<K> {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    ) {
      throw new Error('Invalid system mappings.');
    }
    const result: Record<string, PluginMappings<K>[string]> = Object.create(null);
    for (const [id, entry] of Object.entries(value)) {
      if (!isSystemId(id)) {
        throw new Error('Invalid mapping system ID.');
      }
      result[id] = this.definition.validateValue(entry);
    }
    return Object.freeze(result);
  }

}
