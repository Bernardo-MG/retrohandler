import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import defaults from './default-mappings.json';

export class RetroPieConfiguration extends PluginConfigurationStore<Readonly<Record<string, string>>> {
  constructor(file: string) {
    super(file, defaults, RetroPieConfiguration.validateMappings);
  }

  public static isValidFolder(value: unknown): value is string {
    return (
      typeof value === 'string' &&
      /^[a-z0-9][a-z0-9_-]{0,49}$/.test(value) &&
      !['con', 'prn', 'nul', 'aux'].includes(value)
    );
  }

  private static validateMappings(value: unknown): Readonly<Record<string, string>> {
    return mappingRecord(value, (entry) => {
      const folder = typeof entry === 'string' ? entry.trim() : '';
      if (!RetroPieConfiguration.isValidFolder(folder)) {
        throw new Error('Invalid RetroPie folder.');
      }
      return folder;
    });
  }
}
