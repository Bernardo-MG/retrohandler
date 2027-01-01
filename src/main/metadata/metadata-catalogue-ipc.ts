import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { RegistryView } from '../components/registry';
import type { MetadataCatalogueManager } from '../plugins/capabilities';
import { throwIfCancelled } from '../components/cancellation';
import { parseRegistryId } from '../ipc/validation';

export function registerMetadataCatalogueIpc(
  providers: RegistryView<MetadataCatalogueManager>,
  ipcMain: Pick<IpcMain, 'handle'>,
  shutdown: AbortSignal,
  confirmClear: (name: string) => Promise<boolean>
): void {
  const active = new Set<string>();

  ipcMain.handle(channels.clearMetadataCatalogue, async (event: IpcMainInvokeEvent, rawId: unknown) => {
    const id = parseRegistryId(rawId);
    const provider = providers.require(id, `Unknown metadata catalogue provider: ${id}.`);
    if (!provider.clearCatalogue) {
      throw new Error('This provider does not support catalogue cleanup.');
    }
    if (active.has(id)) {
      throw new Error('A metadata catalogue operation is already running.');
    }
    active.add(id);
    try {
      if (!(await confirmClear(provider.name))) {
        return false;
      }
      throwIfCancelled(shutdown);
      if (event.sender.isDestroyed()) {
        throw new Error('Metadata catalogue sender is no longer available.');
      }
      return provider.clearCatalogue();
    } finally {
      active.delete(id);
    }
  });
}
