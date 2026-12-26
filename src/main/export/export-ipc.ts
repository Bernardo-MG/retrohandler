import type { Dialog, IpcMain, WebContents } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { ExportWorkflowService } from './export-workflow-service';
import { parseCollisionSelections, parseExportOptions } from './export-validation';
import { parseRegistryId } from '../ipc/validation';
import type { LibraryOperations } from '../library/library-operations';

export function registerExportIpc(
  workflow: ExportWorkflowService,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>,
  operations: LibraryOperations
): void {
  // Retain at most one captured selection. Only its originating renderer may consume it.
  let pending: {
    id: string;
    sender: WebContents;
    onDestroyed: () => void;
  } | null = null;
  let exporting = false;

  function clearPending(): void {
    if (pending) {
      pending.sender.removeListener('destroyed', pending.onDestroyed);
      workflow.discard(pending.id);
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

  ipcMain.handle(channels.listExporters, () => workflow.listExporters());
  ipcMain.handle(channels.chooseExportFolder, chooseDestination);
  ipcMain.handle(channels.prepareExport, (event, exporterId: unknown, raw: unknown) =>
    exclusive(() =>
      operations.run('configuration export preparation', async () => {
        const id = parseRegistryId(exporterId);
        const options = parseExportOptions(raw);
        clearPending();
        const review = await workflow.prepare(id, options);
        const sender = event.sender;
        if (sender.isDestroyed()) {
          workflow.discard(review.preparationId);
          throw new Error('Export window is unavailable.');
        }
        const { preparationId } = review;
        const onDestroyed = () => {
          if (pending?.id === preparationId) {
            clearPending();
          }
        };
        pending = { id: preparationId, sender, onDestroyed };
        sender.once('destroyed', onDestroyed);
        return review;
      })
    )
  );
  ipcMain.handle(channels.runExport, (event, id: unknown, raw: unknown) =>
    exclusive(() =>
      operations.run('configuration export', async () => {
        if (!pending || pending.id !== id || pending.sender.id !== event.sender.id) {
          throw new Error('Export preparation is missing or no longer active. Start the export again.');
        }
        const preparationId = pending.id;
        pending.sender.removeListener('destroyed', pending.onDestroyed);
        pending = null;
        try {
          const selections = parseCollisionSelections(raw);
          if (event.sender.isDestroyed()) {
            throw new Error('Export window is unavailable.');
          }
          return await workflow.run(preparationId, selections);
        } finally {
          workflow.discard(preparationId);
        }
      })
    )
  );
  ipcMain.handle(channels.discardExport, (event, id: unknown) => {
    if (pending && pending.id === id && pending.sender.id === event.sender.id) {
      clearPending();
    }
  });
}
