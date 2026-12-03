import path from 'node:path';
import { createLaunchBoxConfiguration } from '../plugins/implementations/launchbox';
import { createLibretroConfiguration } from '../plugins/implementations/libretro';
import { createRetroPieConfiguration } from '../plugins/implementations/retropie';

export function createBuiltinConfigurations(root: string) {
  const directory = path.join(root, 'plugins');
  return {
    launchbox: createLaunchBoxConfiguration(path.join(directory, 'launchbox.json')),
    libretro: createLibretroConfiguration(path.join(directory, 'libretro.json')),
    retropie: createRetroPieConfiguration(path.join(directory, 'retropie.json'))
  };
}
