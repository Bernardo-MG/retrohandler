import type { JsonConfigurationFile } from '../../../components/filesystem/json-configuration-file';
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
      file,
      defaults,
      LibretroConfiguration.validate
    );
  }

  private static validate(entry: unknown): string {
    const platform = typeof entry === 'string' ? entry.trim() : '';
    if (!LibretroPlatformResolver.isValidPlatform(platform)) {
      throw new Error('Invalid Libretro platform.');
    }
    return platform;
  }
}
