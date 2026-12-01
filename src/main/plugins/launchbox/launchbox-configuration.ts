import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import defaults from './default-mappings.json';

export class LaunchBoxConfiguration extends PluginConfigurationStore<
  Readonly<Record<string, readonly string[]>>
> {
  constructor(file: string) {
    super(file, defaults, LaunchBoxConfiguration.validateMappings);
  }

  private static validateMappings(value: unknown): Readonly<Record<string, readonly string[]>> {
    return mappingRecord(value, (entry) => {
      if (!Array.isArray(entry)) {
        throw new Error('Invalid LaunchBox platforms.');
      }
      return Object.freeze(
        Array.from(entry, (name: unknown) => {
          if (
            typeof name !== 'string' ||
            !name.trim() ||
            name.length > 256 ||
            /[\x00-\x1f\x7f]/.test(name)
          ) {
            throw new Error('Invalid LaunchBox platform.');
          }
          return name.trim();
        })
      );
    });
  }
}
