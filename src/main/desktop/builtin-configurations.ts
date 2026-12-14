import path from 'node:path';
import { MappingConfiguration } from '../plugins/configuration/mapping-configuration';
import { JsonConfigurationFile } from '../components/filesystem/json-configuration-file';
// Configuration modules are public entry points independent of provider initialization.
import { launchBoxConfiguration } from '../plugins/implementations/launchbox/launchbox-configuration';
import { libretroConfiguration } from '../plugins/implementations/libretro/libretro-configuration';
import { retroPieConfiguration } from '../plugins/implementations/retropie/retropie-configuration';

export function createBuiltinConfigurations(root: string) {
  const directory = path.join(root, 'plugins');
  return {
    launchbox: new MappingConfiguration(
      new JsonConfigurationFile(path.join(directory, `${launchBoxConfiguration.id}.json`)),
      launchBoxConfiguration
    ),
    libretro: new MappingConfiguration(
      new JsonConfigurationFile(path.join(directory, `${libretroConfiguration.id}.json`)),
      libretroConfiguration
    ),
    retropie: new MappingConfiguration(
      new JsonConfigurationFile(path.join(directory, `${retroPieConfiguration.id}.json`)),
      retroPieConfiguration
    )
  };
}
