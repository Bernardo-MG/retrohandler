import path from 'node:path';
import { createLaunchBoxConfiguration } from './launchbox';
import { createLibretroConfiguration } from './libretro';
import { createRetroPieConfiguration } from './retropie';

export function createBuiltinConfigurations(root: string) {
  const directory = path.join(root, 'plugins');
  return {
    launchbox: createLaunchBoxConfiguration(path.join(directory, 'launchbox.json')),
    libretro: createLibretroConfiguration(path.join(directory, 'libretro.json')),
    retropie: createRetroPieConfiguration(path.join(directory, 'retropie.json'))
  };
}
