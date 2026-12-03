import { mappingRecord } from '../../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../../configuration/plugin-configuration-store';
import type { MappingConfigurationSnapshot } from '../../../../contracts/plugins/configuration';
import { MappingConfiguration } from '../../configuration/mapping-configuration';
import type { PluginConfiguration } from '../../configuration/plugin-configuration';
import defaults from './default-mappings.json';
import { LibretroPlatformResolver } from './libretro-platform-resolver';

export function createLibretroConfiguration(
  file: string
): PluginConfigurationStore<Readonly<Record<string, string>>> {
  return new PluginConfigurationStore(file, defaults, validateLibretroMappings);
}

export function createLibretroMappingConfiguration(
  plugin: Pick<PluginConfiguration, 'id' | 'name'>,
  store: PluginConfigurationStore<Readonly<Record<string, string>>>
): PluginConfiguration<MappingConfigurationSnapshot> {
  return new MappingConfiguration(plugin.id, plugin.name, 'string', 'Artwork platform', store);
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
