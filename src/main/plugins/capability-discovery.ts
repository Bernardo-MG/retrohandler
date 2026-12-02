import type { ArtworkProviderInfo, ExporterInfo, MetadataProviderInfo } from '../../contracts/plugins/contracts';
import type { RegistryView } from '../components/registry';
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

export function listMetadataProviders(providers: RegistryView<MetadataProviderInfo>): MetadataProviderInfo[] {
  return providers.list().map(({ id, name }) => ({ id, name }));
}

export function listArtworkProviders(providers: RegistryView<ArtworkProviderInfo>): ArtworkProviderInfo[] {
  return providers.list().map(({ id, name }) => ({ id, name }));
}
