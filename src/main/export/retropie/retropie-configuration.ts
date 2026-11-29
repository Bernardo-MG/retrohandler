import { mappingRecord, PluginConfigurationStore } from '../../plugins/plugin-configuration-store';
import defaults from './default-mappings.json';

export function validateRetroPieMappings(value: unknown): Readonly<Record<string, string>> {
  return mappingRecord(value, (entry) => {
    const folder = typeof entry === 'string' ? entry.trim() : '';
    if (!/^[a-z0-9][a-z0-9_-]{0,49}$/.test(folder) || ['con', 'prn', 'nul', 'aux'].includes(folder)) {
      throw new Error('Invalid RetroPie folder.');
    }
    return folder;
  });
}

export function createRetroPieConfiguration(file: string) {
  return new PluginConfigurationStore(file, defaults, validateRetroPieMappings);
}
