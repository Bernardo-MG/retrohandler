import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import defaults from './default-mappings.json';
import { LibretroPlatformResolver } from './libretro-platform-resolver';

export class LibretroConfiguration extends PluginConfigurationStore<Readonly<Record<string, string>>> {
  constructor(file: string) {
    super(file, defaults, LibretroConfiguration.validateMappings);
  }

  private static validateMappings(value: unknown): Readonly<Record<string, string>> {
    return mappingRecord(value, (entry) => {
      const platform = typeof entry === 'string' ? entry.trim() : '';
      if (!LibretroPlatformResolver.isValidPlatform(platform)) {
        throw new Error('Invalid Libretro platform.');
      }
      return platform;
    });
  }
}
