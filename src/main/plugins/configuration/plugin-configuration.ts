import type { PluginConfigurationSnapshot } from '../../../contracts/plugins/configuration';

/** Configuration boundary: the selected registration owns validation and typed persistence. */
export interface PluginConfiguration<
  TSnapshot extends PluginConfigurationSnapshot = PluginConfigurationSnapshot
> {
  readonly id: string;
  readonly name: string;
  snapshot(): TSnapshot;
  save(value: unknown): TSnapshot;
  reset(): TSnapshot;
}
