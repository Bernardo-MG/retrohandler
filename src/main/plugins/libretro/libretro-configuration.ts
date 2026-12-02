import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import defaults from './default-mappings.json';
import { LibretroPlatformResolver } from './libretro-platform-resolver';

export function createLibretroConfiguration(
  file: string
): PluginConfigurationStore<Readonly<Record<string, string>>> {
  return new PluginConfigurationStore(file, defaults, validateLibretroMappings);
}

export function validateLibretroMappings(value: unknown): Readonly<Record<string, string>> {
  return mappingRecord(value, (entry) => {
    const platform = typeof entry === 'string' ? entry.trim() : '';
    if (!LibretroPlatformResolver.isValidPlatform(platform)) {
      throw new Error('Invalid Libretro platform.');
    }
    return platform;
  });
}
