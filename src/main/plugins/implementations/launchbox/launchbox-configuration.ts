import { mappingRecord } from '../../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../../configuration/plugin-configuration-store';
import type { MappingConfigurationSnapshot } from '../../../../contracts/plugins/configuration';
import { MappingConfiguration } from '../../configuration/mapping-configuration';
import type { PluginConfiguration } from '../../configuration/plugin-configuration';
import defaults from './default-mappings.json';

export function createLaunchBoxConfiguration(
  file: string
): PluginConfigurationStore<Readonly<Record<string, readonly string[]>>> {
  return new PluginConfigurationStore(file, defaults, validateLaunchBoxMappings);
}

export function createLaunchBoxMappingConfiguration(
  plugin: Pick<PluginConfiguration, 'id' | 'name'>,
  store: PluginConfigurationStore<Readonly<Record<string, readonly string[]>>>
): PluginConfiguration<MappingConfigurationSnapshot> {
  return new MappingConfiguration(plugin.id, plugin.name, 'string-array', 'Platform names', store);
}

export function validateLaunchBoxMappings(value: unknown): Readonly<Record<string, readonly string[]>> {
  return mappingRecord(value, (entry) => {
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
  });
}
