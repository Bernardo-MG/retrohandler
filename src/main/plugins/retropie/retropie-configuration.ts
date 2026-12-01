import { isExportFolderMapping } from '../../../shared';
import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import defaults from './default-mappings.json';

export class RetroPieConfiguration extends PluginConfigurationStore<Readonly<Record<string, string>>> {
  constructor(file: string) {
    super(file, defaults, RetroPieConfiguration.validateMappings);
  }

  private static validateMappings(value: unknown): Readonly<Record<string, string>> {
    return mappingRecord(value, (entry) => {
      const folder = typeof entry === 'string' ? entry.trim() : '';
      if (!isExportFolderMapping(folder)) {
        throw new Error('Invalid RetroPie folder.');
      }
      return folder;
    });
  }
}
