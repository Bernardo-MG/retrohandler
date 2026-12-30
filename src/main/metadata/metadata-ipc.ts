import type { IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import { isSystemId } from '../../domain/model/system-identity';
import type { MetadataSearch } from '../../contracts/plugins/metadata';
import type { RegistryView } from '../components/registry';
import type { MetadataProvider } from '../plugins/capabilities';
import { isText } from '../../contracts/validation';
import { parseRegistryId } from '../ipc/validation';

function parseMetadataSearch(query: unknown, system: unknown): MetadataSearch {
  if (!isText(query, 120) || !isSystemId(system)) {
    throw new Error('Invalid metadata search.');
  }
  return { query, system };
}

/** Metadata search is independent of the selected persistence model. */
export function registerMetadataProviderIpc(
  metadataProviders: RegistryView<MetadataProvider>,
  ipcMain: Pick<IpcMain, 'handle'>,
  shutdown = new AbortController().signal
): void {
  ipcMain.handle(channels.listMetadataProviders, () => metadataProviders.identities());
  ipcMain.handle(channels.searchMetadata, async (_event, providerId: unknown, query: unknown, system: unknown) => {
    const id = parseRegistryId(providerId);
    const request = parseMetadataSearch(query, system);
    const provider = metadataProviders.require(id, `Unknown metadata provider: ${id}.`);
    await provider.prepareSearch?.(shutdown);
    return provider.search(request);
  });
}
