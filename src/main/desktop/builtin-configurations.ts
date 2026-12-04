import path from 'node:path';
import { JsonConfigurationFile } from '../components/filesystem/json-configuration-file';
import { LaunchBoxConfiguration } from '../plugins/implementations/launchbox';
import { LibretroConfiguration } from '../plugins/implementations/libretro';
import { RetroPieConfiguration } from '../plugins/implementations/retropie';

export function createBuiltinConfigurations(root: string) {
  const directory = path.join(root, 'plugins');
  return {
    launchbox: new LaunchBoxConfiguration(new JsonConfigurationFile(path.join(directory, 'launchbox.json'))),
    libretro: new LibretroConfiguration(new JsonConfigurationFile(path.join(directory, 'libretro.json'))),
    retropie: new RetroPieConfiguration(new JsonConfigurationFile(path.join(directory, 'retropie.json')))
  };
}
