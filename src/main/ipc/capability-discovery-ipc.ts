import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { ArtworkProviderInfo, ExporterInfo, MetadataProviderInfo } from '../../contracts/plugins/contracts';
import type { RegistryView } from '../components/registry';
import type { Exporter } from '../export';
import type { ArtworkProvider, MetadataProvider } from '../metadata';
import type { PluginConfiguration } from '../plugins/plugin-configuration';

export function registerExporterDiscoveryIpc(
  exporters: RegistryView<Exporter>,
  configurations: RegistryView<PluginConfiguration>
): void {
  ipcMain.handle(channels.listExporters, (): ExporterInfo[] =>
    exporters.identities().map(({ id, name }) => ({
      id,
      name,
      configurable: configurations.get(id) !== undefined
    }))
  );
}

export function registerMetadataDiscoveryIpc(providers: RegistryView<MetadataProvider>): void {
  ipcMain.handle(channels.listMetadataProviders, (): MetadataProviderInfo[] => providers.identities());
}

export function registerArtworkDiscoveryIpc(providers: RegistryView<ArtworkProvider>): void {
  ipcMain.handle(channels.listArtworkProviders, (): ArtworkProviderInfo[] => providers.identities());
}
