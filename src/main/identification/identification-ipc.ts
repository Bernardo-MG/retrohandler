import type { Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { FileInspectionReceipt } from '../../contracts/identification';
import type { IdentificationService } from '.';
import type { LibraryOperations } from '../library/library-operations';
import { RendererJobs, sendProgress } from '../ipc/renderer-jobs';
import { parseRecordId, parseJobId, parseRomId, parseSystemId } from '../library/library-validation';

export function registerIdentificationIpc(
  identification: Pick<
    IdentificationService,
    | 'assignDatSystem'
    | 'listDats'
    | 'importDat'
    | 'removeDat'
    | 'inspectRom'
    | 'inspectSystem'
    | 'evaluateRom'
    | 'compareRom'
  >,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog' | 'showMessageBox'>,
  operations: LibraryOperations,
  shutdown: AbortSignal,
  hasSystem: (id: string) => boolean
): void {
  const jobs = new RendererJobs(
    { busy: 'ROM inspection is running.', destroyed: 'Inspection sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.listDatCatalogues, () => identification.listDats());
  ipcMain.handle(channels.importDatCatalogue, (_event, system: unknown) =>
    operations.run('DAT import', async () => {
      const systemId = parseSystemId(system);
      if (!hasSystem(systemId)) {
        throw new Error('Unknown system ID.');
      }
      const selection = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Logiqx DAT XML', extensions: ['dat', 'xml'] }]
      });
      if (selection.canceled || !selection.filePaths[0]) {
        return null;
      }
      return identification.importDat(
        selection.filePaths[0],
        systemId,
        async (name) => {
          const confirmation = await dialog.showMessageBox({
            type: 'warning',
            title: 'Replace DAT catalogue',
            message: `Replace the DAT catalogue "${name}"?`,
            detail:
              'Existing catalogue definitions and their matches will be replaced. ROM files and metadata will not change.',
            buttons: ['Cancel', 'Replace'],
            defaultId: 0,
            cancelId: 0,
            noLink: true
          });
          return confirmation.response === 1;
        },
        shutdown
      );
    })
  );
  ipcMain.handle(channels.assignDatSystem, (_event, id: unknown, system: unknown) => {
    operations.assertIdle();
    const systemId = parseSystemId(system);
    if (!hasSystem(systemId)) {
      throw new Error('Unknown system ID.');
    }
    return identification.assignDatSystem(parseRecordId(id), systemId);
  });
  ipcMain.handle(channels.removeDatCatalogue, (_event, id: unknown) => {
    operations.assertIdle();
    return identification.removeDat(parseRecordId(id));
  });
  function inspect(event: IpcMainInvokeEvent, id: string, jobId: string, scope: 'rom' | 'system') {
    return operations.run('ROM inspection', () =>
      jobs.run(event.sender, jobId, (signal) => {
        const options = {
          signal,
          onProgress: (receipt: FileInspectionReceipt, processed: number, total: number) =>
            sendProgress(event.sender, channels.onInspectionProgress, {
              jobId,
              progress: { receipt, processed, total }
            })
        };
        return scope === 'rom'
          ? identification.inspectRom(id, options)
          : identification.inspectSystem(id, options);
      })
    );
  }
  ipcMain.handle(channels.inspectRom, (event, id: unknown, job: unknown) =>
    inspect(event, parseRomId(id), parseJobId(job), 'rom')
  );
  ipcMain.handle(channels.inspectSystem, (event, id: unknown, job: unknown) =>
    inspect(event, parseSystemId(id), parseJobId(job), 'system')
  );
  ipcMain.handle(channels.cancelInspection, (event, job: unknown) => jobs.cancel(event.sender.id, job));
  ipcMain.handle(channels.getRomIdentification, (_event, id: unknown) =>
    operations.run('ROM identification', () => identification.evaluateRom(parseRomId(id), shutdown))
  );
  ipcMain.handle(channels.compareRom, (_event, id: unknown, datId: unknown) =>
    operations.run('ROM comparison', () =>
      identification.compareRom(parseRomId(id), parseRecordId(datId), shutdown)
    )
  );
}
