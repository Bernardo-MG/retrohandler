import type { PluginCapability, PluginInfo } from '../../contracts/plugins/plugin-info';
import type { RegistryIdentity } from '../../contracts/registry-identity';

type PluginRegistration = RegistryIdentity & { readonly description?: string };

/** Combine actual registrations, including plugins without editable configuration. */
export function listPlugins(
  registrations: Readonly<Record<PluginCapability, readonly PluginRegistration[]>>,
  configurations: readonly PluginRegistration[]
): PluginInfo[] {
  const plugins = new Map<string, PluginInfo>();
  const configurable = new Set(configurations.map(({ id }) => id));
  function include(entry: PluginRegistration, capability?: PluginCapability): void {
    const existing = plugins.get(entry.id);
    plugins.set(entry.id, {
      id: entry.id,
      name: existing?.name ?? entry.name,
      description: existing?.description || entry.description || '',
      capabilities: [...(existing?.capabilities ?? []), ...(capability ? [capability] : [])],
      configurable: configurable.has(entry.id)
    });
  }
  for (const capability of ['metadata', 'artwork', 'export', 'metadata-catalogue'] as const) {
    for (const entry of registrations[capability]) {
      include(entry, capability);
    }
  }
  for (const entry of configurations) {
    include(entry);
  }
  return [...plugins.values()];
}
