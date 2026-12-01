import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import defaults from './default-mappings.json';

export function isLibretroPlatform(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9 _().+-]{0,199}$/.test(value);
}

export function validateLibretroMappings(value: unknown): Readonly<Record<string, string>> {
  return mappingRecord(value, (entry) => {
    const platform = typeof entry === 'string' ? entry.trim() : '';
    if (!isLibretroPlatform(platform)) {
      throw new Error('Invalid Libretro platform.');
    }
    return platform;
  });
}

export function createLibretroConfiguration(file: string) {
  return new PluginConfigurationStore(file, defaults, validateLibretroMappings);
}
