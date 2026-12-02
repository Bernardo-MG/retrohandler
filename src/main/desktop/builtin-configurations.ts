import path from 'node:path';
import { createLaunchBoxConfiguration } from '../plugins/launchbox';
import { createLibretroConfiguration } from '../plugins/libretro';
import { createRetroPieConfiguration } from '../plugins/retropie';

export function createBuiltinConfigurations(root: string) {
  const directory = path.join(root, 'plugins');
  return {
    launchbox: createLaunchBoxConfiguration(path.join(directory, 'launchbox.json')),
    libretro: createLibretroConfiguration(path.join(directory, 'libretro.json')),
    retropie: createRetroPieConfiguration(path.join(directory, 'retropie.json'))
  };
}
