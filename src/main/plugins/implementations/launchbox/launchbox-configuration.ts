import type { MappingDefinition } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';
import { launchBoxIdentity } from './launchbox-identity';

export const launchBoxConfiguration: MappingDefinition<'string-array'> = {
  ...launchBoxIdentity,
  kind: 'string-array',
  label: 'Platform names',
  defaults,
  validateValue(entry: unknown): readonly string[] {
    if (!Array.isArray(entry)) {
      throw new Error('Invalid LaunchBox platforms.');
    }
    return Object.freeze(
      Array.from(entry, (name: unknown) => {
        if (typeof name !== 'string' || !name.trim() || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) {
          throw new Error('Invalid LaunchBox platform.');
        }
        return name.trim();
      })
    );
  }
};
