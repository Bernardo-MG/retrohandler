import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import defaults from './default-mappings.json';

export class LibretroConfiguration extends PluginConfigurationStore<Readonly<Record<string, string>>> {
  constructor(file: string) {
    super(file, defaults, LibretroConfiguration.validateMappings);
  }

  public static isValidPlatform(value: unknown): value is string {
    return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9 _().+-]{0,199}$/.test(value);
  }

  private static validateMappings(value: unknown): Readonly<Record<string, string>> {
    return mappingRecord(value, (entry) => {
      const platform = typeof entry === 'string' ? entry.trim() : '';
      if (!LibretroConfiguration.isValidPlatform(platform)) {
        throw new Error('Invalid Libretro platform.');
      }
      return platform;
    });
  }
}
