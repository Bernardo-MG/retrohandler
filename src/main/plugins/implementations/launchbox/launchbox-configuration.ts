import { mappingRecord } from '../../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../../configuration/plugin-configuration-store';
import { MappingConfiguration } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';

export const launchBoxIdentity = { id: 'launchbox', name: 'LaunchBox' } as const;

export function createLaunchBoxConfiguration(file: string): MappingConfiguration<'string-array'> {
  return new MappingConfiguration(
    launchBoxIdentity.id,
    launchBoxIdentity.name,
    'string-array',
    'Platform names',
    new PluginConfigurationStore(file, defaults, validateLaunchBoxMappings)
  );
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
