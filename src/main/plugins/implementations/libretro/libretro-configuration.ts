import type { MappingDefinition } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';
import { LibretroPlatformResolver } from './libretro-platform-resolver';
import { libretroIdentity } from './libretro-identity';

export const libretroConfiguration: MappingDefinition<'string'> = {
  ...libretroIdentity,
  kind: 'string',
  label: 'Artwork platform',
  defaults,
  validateValue(entry: unknown): string {
    const platform = typeof entry === 'string' ? entry.trim() : '';
    if (!LibretroPlatformResolver.isValidPlatform(platform)) {
      throw new Error('Invalid Libretro platform.');
    }
    return platform;
  }
};
