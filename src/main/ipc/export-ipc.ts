import { randomUUID } from 'node:crypto';
import type { Dialog, IpcMain, WebContents } from 'electron';
import { channels } from '../../ipc-channels';
import type { RegistryView } from '../components/registry';
import type { LibraryEntry } from '../../shared';
import type { CollectionExportEntry, ExportService, ExportSelection } from '../plugins/export';
import { parseCollisionSelections, parseExportOptions } from './export-validation';
import { parseRegistryId } from './validation';
import type { LibraryOperations } from '../services/library';

export function registerExportIpc<T extends LibraryEntry | CollectionExportEntry>(
  exportServices: RegistryView<ExportService<T>>,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>,
  operations: LibraryOperations
): void {
  // Retain at most one captured selection. Only its originating renderer may consume it.
  let pending: {
    id: string;
    sender: WebContents;
    preparation: ExportSelection<T>;
    service: ExportService<T>;
    onDestroyed: () => void;
  } | null = null;
  let exporting = false;

  function clearPending(): void {
    if (pending) {
      pending.sender.removeListener('destroyed', pending.onDestroyed);
      pending = null;
    }
  }

  async function exclusive<T>(operation: () => Promise<T>): Promise<T> {
    if (exporting) {
      throw new Error('Another configuration export is running.');
    }
    exporting = true;
    try {
      return await operation();
    } finally {
      exporting = false;
    }
  }

  async function chooseDestination(): Promise<string | null> {
    const chosen = await dialog.showOpenDialog({
      title: 'Choose export folder',
      properties: ['openDirectory', 'createDirectory']
    });
    return chosen.canceled ? null : (chosen.filePaths[0] ?? null);
  }

  ipcMain.handle(channels.listExporters, () => exportServices.identities());
  ipcMain.handle(channels.chooseExportFolder, chooseDestination);
  ipcMain.handle(channels.prepareExport, (event, exporterId: unknown, raw: unknown) =>
    exclusive(async () => {
      const id = parseRegistryId(exporterId);
      const service = exportServices.require(id, `Unknown exporter: ${id}.`);
      const options = parseExportOptions(raw);
      clearPending();
      const preparation = await service.prepare(options);
      const sender = event.sender;
      if (sender.isDestroyed()) {
        throw new Error('Export window is unavailable.');
      }
      const preparationId = randomUUID();
      const onDestroyed = () => {
        if (pending?.id === preparationId) {
          clearPending();
        }
      };
      pending = { id: preparationId, sender, preparation, service, onDestroyed };
      sender.once('destroyed', onDestroyed);
      return { ...preparation.validation, preparationId };
    })
  );
  ipcMain.handle(channels.runExport, (event, id: unknown, raw: unknown) =>
    exclusive(() =>
      operations.run('configuration export', async () => {
        if (!pending || pending.id !== id || pending.sender.id !== event.sender.id) {
          throw new Error('Export preparation is missing or no longer active. Start the export again.');
        }
        const { preparation, service } = pending;
        clearPending();
        const selections = parseCollisionSelections(raw);
        const plan = service.plan(preparation, selections);
        if (event.sender.isDestroyed()) {
          throw new Error('Export window is unavailable.');
        }
        return service.execute(plan);
      })
    )
  );
  ipcMain.handle(channels.discardExport, (event, id: unknown) => {
    if (pending && pending.id === id && pending.sender.id === event.sender.id) {
      clearPending();
    }
  });
}
