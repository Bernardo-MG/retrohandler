import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { PluginConfigurationSnapshot } from '../../../contracts/plugins/configuration';

/** Configuration boundary: the selected registration owns validation and typed persistence. */
export interface PluginConfiguration<
  TSnapshot extends PluginConfigurationSnapshot = PluginConfigurationSnapshot
> extends RegistryIdentity {
  snapshot(): TSnapshot;
  save(value: unknown): TSnapshot;
  reset(): TSnapshot;
}
