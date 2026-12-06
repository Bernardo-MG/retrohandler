import type { MappingConfigurationSnapshot, MappingValueKind } from '../../../contracts/plugins/configuration';
import type { PluginConfiguration } from './plugin-configuration';
import { JsonConfigurationFile } from '../../components/filesystem/json-configuration-file';

type MappingValueByKind = {
  string: string;
  'string-array': readonly string[];
};

type MappingValues<K extends MappingValueKind> = Readonly<Record<string, MappingValueByKind[K]>>;

type TypedMappingSnapshot<K extends MappingValueKind> = MappingConfigurationSnapshot & {
  kind: K;
  mappings: MappingValues<K>;
};

export type MappingDefinition<K extends MappingValueKind> = {
  readonly id: string;
  readonly name: string;
  readonly kind: K;
  readonly label: string;
  readonly defaults: MappingValues<K>;
  readonly validateValue: (value: unknown) => MappingValueByKind[K];
};

export class MappingConfiguration<K extends MappingValueKind>
  implements PluginConfiguration<TypedMappingSnapshot<K>>
{
  private current: MappingValues<K>;
  private readonly defaults: MappingValues<K>;
  private readonly warning: string | null;

  public readonly id: string;
  public readonly name: string;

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

  public snapshot(): TypedMappingSnapshot<K> {
    return {
      pluginId: this.id,
      kind: this.definition.kind,
      label: this.definition.label,
      mappings: this.current,
      warning: this.warning
    };
  }

  public save(value: unknown): TypedMappingSnapshot<K> {
    if (this.warning) {
      throw new Error(this.warning);
    }
    const next = this.validateRecord(value);
    this.file.write(next);
    this.current = next;
    return this.snapshot();
  }

  public reset(): TypedMappingSnapshot<K> {
    return this.save(this.defaults);
  }

  private validateRecord(value: unknown): MappingValues<K> {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    ) {
      throw new Error('Invalid system mappings.');
    }
    const result: Record<string, MappingValueByKind[K]> = Object.create(null);
    for (const [id, entry] of Object.entries(value)) {
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || ['constructor', 'prototype', '__proto__'].includes(id)) {
        throw new Error('Invalid mapping system ID.');
      }
      result[id] = this.definition.validateValue(entry);
    }
    return Object.freeze(result);
  }
}
