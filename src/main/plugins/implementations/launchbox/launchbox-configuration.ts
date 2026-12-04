import type { JsonConfigurationFile } from '../../../components/filesystem/json-configuration-file';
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
      file,
      defaults,
      LaunchBoxConfiguration.validate
    );
  }

  private static validate(entry: unknown): readonly string[] {
    if (!Array.isArray(entry)) {
      throw new Error('Invalid LaunchBox platforms.');
    }
    return Object.freeze(
      Array.from(entry, (name: unknown) => {
        if (typeof name !== 'string' || !name.trim() || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) {
          throw new Error('Invalid LaunchBox platform.');
        }
        return name.trim();
      })
    );
  }
}
