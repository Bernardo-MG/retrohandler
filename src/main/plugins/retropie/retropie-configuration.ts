import { isExportFolderMapping } from '../../../shared';
import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import { MappingConfiguration, type PluginConfiguration } from '../plugin-configuration';
import defaults from './default-mappings.json';

export function createRetroPieConfiguration(
  file: string
): PluginConfigurationStore<Readonly<Record<string, string>>> {
  return new PluginConfigurationStore(file, defaults, validateRetroPieMappings);
}

export function createRetroPieMappingConfiguration(
  plugin: Pick<PluginConfiguration, 'id' | 'name'>,
  store: PluginConfigurationStore<Readonly<Record<string, string>>>
): PluginConfiguration {
  return new MappingConfiguration(
    plugin.id,
    plugin.name,
    'single',
    'Export folder',
    store,
    validateRetroPieMappings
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
