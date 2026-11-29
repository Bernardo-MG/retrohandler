import path from 'node:path';
import { createLaunchBoxConfiguration } from '../metadata/launchbox/launchbox-configuration';
import { createLibretroConfiguration } from '../metadata/libretro/libretro-configuration';
import { createRetroPieConfiguration } from '../export/retropie/retropie-configuration';

export function createBuiltinConfigurations(root: string) {
  const directory = path.join(root, 'plugins');
  return {
    launchbox: createLaunchBoxConfiguration(path.join(directory, 'launchbox.json')),
    libretro: createLibretroConfiguration(path.join(directory, 'libretro.json')),
    retropie: createRetroPieConfiguration(path.join(directory, 'retropie.json'))
  };
}
