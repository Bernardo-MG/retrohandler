import type { MappingDefinition } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';

/** RetroPie system folders use a restricted lowercase identifier. */
export function isRetroPieFolder(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);
}

export const retroPieConfiguration: MappingDefinition<'string'> = {
  id: 'retropie',
  name: 'RetroPie',
  kind: 'string',
  label: 'Export folder',
  defaults,
  validateValue(entry: unknown): string {
    const folder = typeof entry === 'string' ? entry.trim() : '';
    if (!isRetroPieFolder(folder)) {
      throw new Error('Invalid RetroPie folder.');
    }
    return folder;
  }
};
