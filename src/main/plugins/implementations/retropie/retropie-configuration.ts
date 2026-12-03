import { isExportFolderMapping } from '../../../../contracts/plugins/export';
import { mappingRecord } from '../../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../../configuration/plugin-configuration-store';
import { MappingConfiguration } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';

export const retroPieIdentity = { id: 'retropie', name: 'RetroPie' } as const;

export function createRetroPieConfiguration(file: string): MappingConfiguration<'string'> {
  return new MappingConfiguration(
    retroPieIdentity.id,
    retroPieIdentity.name,
    'string',
    'Export folder',
    new PluginConfigurationStore(file, defaults, validateRetroPieMappings)
  );
}

export function validateRetroPieMappings(value: unknown): Readonly<Record<string, string>> {
  return mappingRecord(value, (entry) => {
    const folder = typeof entry === 'string' ? entry.trim() : '';
    if (!isExportFolderMapping(folder)) {
      throw new Error('Invalid RetroPie folder.');
    }
    return folder;
  });
}
