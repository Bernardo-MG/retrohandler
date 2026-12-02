import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { RegistryView } from '../components/registry';
import type { Exporter } from '../export';
import type { ArtworkProvider, MetadataProvider } from '../metadata';
import type { PluginActionService } from '../plugins/plugin-action-service';
import type { PluginConfiguration } from '../plugins/plugin-configuration';
import { listArtworkProviders, listExporters, listMetadataProviders } from '../plugins/capability-discovery';

export function registerExporterDiscoveryIpc(
  exporters: RegistryView<Exporter>,
  configurations: RegistryView<PluginConfiguration>
): void {
  ipcMain.handle(channels.listExporters, () => listExporters(exporters, configurations));
}

export function registerMetadataDiscoveryIpc(
  providers: RegistryView<MetadataProvider>,
  actions: Pick<PluginActionService, 'list'>
): void {
  ipcMain.handle(channels.listMetadataProviders, () => listMetadataProviders(providers, actions));
}

export function registerArtworkDiscoveryIpc(providers: RegistryView<ArtworkProvider>): void {
  ipcMain.handle(channels.listArtworkProviders, () => listArtworkProviders(providers));
}
