import type { JsonConfigurationFile } from '../../../components/filesystem/json-configuration-file';
import { isExportFolderMapping } from '../../../../contracts/plugins/export';
import { mappingRecord } from '../../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../../configuration/plugin-configuration-store';
import { MappingConfiguration } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';
import { retroPieIdentity } from './retropie-identity';

export class RetroPieConfiguration extends MappingConfiguration<'string'> {
  constructor(file: JsonConfigurationFile) {
    super(
      retroPieIdentity.id,
      retroPieIdentity.name,
      'string',
      'Export folder',
      new PluginConfigurationStore(file, defaults, RetroPieConfiguration.validate)
    );
  }

  private static validate(value: unknown): Readonly<Record<string, string>> {
    return mappingRecord(value, (entry) => {
      const folder = typeof entry === 'string' ? entry.trim() : '';
      if (!isExportFolderMapping(folder)) {
        throw new Error('Invalid RetroPie folder.');
      }
      return folder;
    });
  }
}
