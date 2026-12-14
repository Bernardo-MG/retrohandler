import type { MappingDefinition } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';
import { isSafeUrlPathSegment } from '../../../components/http/url-path-segment';

export function isLibretroPlatform(value: unknown): value is string {
  return isSafeUrlPathSegment(value) && /^[A-Za-z0-9][A-Za-z0-9 _().+-]{0,199}$/.test(value);
}

export const libretroConfiguration: MappingDefinition<'string'> = {
  id: 'libretro',
  name: 'Libretro',
  kind: 'string',
  label: 'Artwork platform',
  defaults,
  validateValue(entry: unknown): string {
    const platform = typeof entry === 'string' ? entry.trim() : '';
    if (!isLibretroPlatform(platform)) {
      throw new Error('Invalid Libretro platform.');
    }
    return platform;
  }
};
