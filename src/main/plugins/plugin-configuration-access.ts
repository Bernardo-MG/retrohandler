import type { PluginConfigurationInfo } from '../../contracts/plugins/contracts';
import type { RegistryView } from '../components/registry';
import type { PluginConfiguration } from './plugin-configuration';

export function listPluginConfigurations(
  configurations: Pick<RegistryView<PluginConfiguration>, 'list'>
): PluginConfigurationInfo[] {
  return configurations.list().map(({ id, name }) => ({ id, name }));
}

export function requirePluginConfiguration(
  configurations: Pick<RegistryView<PluginConfiguration>, 'get'>,
  id: string
): PluginConfiguration {
  const configuration = configurations.get(id);
  if (!configuration) {
    throw new Error(`Plugin ${id} has no editable configuration.`);
  }
  return configuration;
}
