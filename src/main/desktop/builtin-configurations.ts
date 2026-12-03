import path from 'node:path';
import { LaunchBoxConfiguration } from '../plugins/implementations/launchbox';
import { LibretroConfiguration } from '../plugins/implementations/libretro';
import { RetroPieConfiguration } from '../plugins/implementations/retropie';

export function createBuiltinConfigurations(root: string) {
  const directory = path.join(root, 'plugins');
  return {
    launchbox: new LaunchBoxConfiguration(path.join(directory, 'launchbox.json')),
    libretro: new LibretroConfiguration(path.join(directory, 'libretro.json')),
    retropie: new RetroPieConfiguration(path.join(directory, 'retropie.json'))
  };
}
