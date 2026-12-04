import type { JsonConfigurationFile } from '../../../components/filesystem/json-configuration-file';
import { mappingRecord } from '../../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../../configuration/plugin-configuration-store';
import { MappingConfiguration } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';
import { launchBoxIdentity } from './launchbox-identity';

export class LaunchBoxConfiguration extends MappingConfiguration<'string-array'> {
  constructor(file: JsonConfigurationFile) {
    super(
      launchBoxIdentity.id,
      launchBoxIdentity.name,
      'string-array',
      'Platform names',
      new PluginConfigurationStore(file, defaults, LaunchBoxConfiguration.validate)
    );
  }

  private static validate(value: unknown): Readonly<Record<string, readonly string[]>> {
    return mappingRecord(value, (entry) => {
      if (!Array.isArray(entry)) {
        throw new Error('Invalid LaunchBox platforms.');
      }
      return Object.freeze(
        Array.from(entry, (name: unknown) => {
          if (
            typeof name !== 'string' ||
            !name.trim() ||
            name.length > 256 ||
            /[\x00-\x1f\x7f]/.test(name)
          ) {
            throw new Error('Invalid LaunchBox platform.');
          }
          return name.trim();
        })
      );
    });
  }
}
