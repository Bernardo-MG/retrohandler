import { mappingRecord } from '../../../components/validation/mapping-record';
import { PluginConfigurationStore } from '../../configuration/plugin-configuration-store';
import { MappingConfiguration } from '../../configuration/mapping-configuration';
import defaults from './default-mappings.json';
import { LibretroPlatformResolver } from './libretro-platform-resolver';

export const libretroIdentity = { id: 'libretro', name: 'Libretro' } as const;

export function createLibretroConfiguration(file: string): MappingConfiguration<'string'> {
  return new MappingConfiguration(
    libretroIdentity.id,
    libretroIdentity.name,
    'string',
    'Artwork platform',
    new PluginConfigurationStore(file, defaults, validateLibretroMappings)
  );
}

export function validateLibretroMappings(value: unknown): Readonly<Record<string, string>> {
  return mappingRecord(value, (entry) => {
    const platform = typeof entry === 'string' ? entry.trim() : '';
    if (!LibretroPlatformResolver.isValidPlatform(platform)) {
      throw new Error('Invalid Libretro platform.');
    }
    return platform;
  });
}
