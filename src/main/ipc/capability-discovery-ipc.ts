import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { RegistryIdentity } from '../../contracts/registry-identity';
import type { RegistryView } from '../components/registry';
import type { Exporter } from '../export';
import type { ArtworkProvider, MetadataProvider } from '../metadata';

export function registerExporterDiscoveryIpc(exporters: RegistryView<Exporter>): void {
  ipcMain.handle(channels.listExporters, (): RegistryIdentity[] => exporters.identities());
}

export function registerMetadataDiscoveryIpc(providers: RegistryView<MetadataProvider>): void {
  ipcMain.handle(channels.listMetadataProviders, (): RegistryIdentity[] => providers.identities());
}

export function registerArtworkDiscoveryIpc(providers: RegistryView<ArtworkProvider>): void {
  ipcMain.handle(channels.listArtworkProviders, (): RegistryIdentity[] => providers.identities());
}
