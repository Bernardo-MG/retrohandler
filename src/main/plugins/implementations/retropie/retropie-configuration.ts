import { isExportFolderMapping } from '../../../../contracts/plugins/export';
import type { MappingDefinition } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';
import { retroPieIdentity } from './retropie-identity';

export const retroPieConfiguration: MappingDefinition<'string'> = {
  ...retroPieIdentity,
  kind: 'string',
  label: 'Export folder',
  defaults,
  validateValue(entry: unknown): string {
    const folder = typeof entry === 'string' ? entry.trim() : '';
    if (!isExportFolderMapping(folder)) {
      throw new Error('Invalid RetroPie folder.');
    }
    return folder;
  }
};
