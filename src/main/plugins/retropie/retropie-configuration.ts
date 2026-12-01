import { mappingRecord } from '../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../plugin-configuration-store';
import defaults from './default-mappings.json';

export function isRetroPieFolder(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[a-z0-9][a-z0-9_-]{0,49}$/.test(value) &&
    !['con', 'prn', 'nul', 'aux'].includes(value)
  );
}

export function validateRetroPieMappings(value: unknown): Readonly<Record<string, string>> {
  return mappingRecord(value, (entry) => {
    const folder = typeof entry === 'string' ? entry.trim() : '';
    if (!isRetroPieFolder(folder)) {
      throw new Error('Invalid RetroPie folder.');
    }
    return folder;
  });
}

export function createRetroPieConfiguration(file: string) {
  return new PluginConfigurationStore(file, defaults, validateRetroPieMappings);
}
