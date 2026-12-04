import type { JsonConfigurationFile } from '../../../components/filesystem/json-configuration-file';
import { mappingRecord } from '../../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../../configuration/plugin-configuration-store';
import { MappingConfiguration } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';
import { LibretroPlatformResolver } from './libretro-platform-resolver';
import { libretroIdentity } from './libretro-identity';

export class LibretroConfiguration extends MappingConfiguration<'string'> {
  constructor(file: JsonConfigurationFile) {
    super(
      libretroIdentity.id,
      libretroIdentity.name,
      'string',
      'Artwork platform',
      new PluginConfigurationStore(file, defaults, LibretroConfiguration.validate)
    );
  }

  private static validate(value: unknown): Readonly<Record<string, string>> {
    return mappingRecord(value, (entry) => {
      const platform = typeof entry === 'string' ? entry.trim() : '';
      if (!LibretroPlatformResolver.isValidPlatform(platform)) {
        throw new Error('Invalid Libretro platform.');
      }
      return platform;
    });
  }
}
