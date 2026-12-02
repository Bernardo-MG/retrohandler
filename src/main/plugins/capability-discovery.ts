import type { ArtworkProviderInfo, ExporterInfo, MetadataProviderInfo } from '../../contracts/plugins/contracts';
import type { RegistryView } from '../components/registry';
import type { PluginActionService } from './plugin-action-service';
import type { PluginConfiguration } from './plugin-configuration';

export function listExporters(
  exporters: RegistryView<Pick<ExporterInfo, 'id' | 'name'>>,
  configurations: Pick<RegistryView<PluginConfiguration>, 'get'>
): ExporterInfo[] {
  return exporters.list().map(({ id, name }) => ({
    id,
    name,
    configurable: configurations.get(id) !== undefined
  }));
}

export function listMetadataProviders(
  providers: RegistryView<MetadataProviderInfo>,
  actions: Pick<PluginActionService, 'list'>
): MetadataProviderInfo[] {
  return providers.list().map(({ id, name }) => {
    const available = actions.list(id);
    return { id, name, ...(available.length ? { actions: available } : {}) };
  });
}

export function listArtworkProviders(providers: RegistryView<ArtworkProviderInfo>): ArtworkProviderInfo[] {
  return providers.list().map(({ id, name }) => ({ id, name }));
}
