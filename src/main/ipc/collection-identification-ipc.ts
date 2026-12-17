import type { Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import type { FileInspectionReceipt } from '../../contracts/collection-identification';
import type { CollectionIdentificationService } from '../identification';
import type { LibraryOperations } from '../services/library';
import { RendererJobs, sendProgress } from './renderer-jobs';
import {
  parseCollectionId,
  parseCollectionJob,
  parseCollectionRomId,
  parseCollectionSystem
} from './collection-validation';

export function registerCollectionIdentificationIpc(
  identification: Pick<
    CollectionIdentificationService,
    'listDats' | 'importDat' | 'removeDat' | 'inspectRom' | 'inspectSystem' | 'evaluateRom' | 'compareRom'
  >,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog' | 'showMessageBox'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  const jobs = new RendererJobs(
    { busy: 'Collection inspection is running.', destroyed: 'Inspection sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.listCollectionDats, () => identification.listDats());
  ipcMain.handle(channels.importCollectionDat, () =>
    operations.run('DAT import', async () => {
      const selection = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Logiqx DAT XML', extensions: ['dat', 'xml'] }]
      });
      if (selection.canceled || !selection.filePaths[0]) {
        return null;
      }
      return identification.importDat(
        selection.filePaths[0],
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
  ipcMain.handle(channels.removeCollectionDat, (_event, id: unknown) => {
    operations.assertIdle();
    return identification.removeDat(parseCollectionId(id));
  });
  function inspect(event: IpcMainInvokeEvent, id: string, jobId: string, scope: 'rom' | 'system') {
    return operations.run('Collection inspection', () =>
      jobs.run(event.sender, jobId, (signal) => {
        const options = {
          signal,
          onProgress: (receipt: FileInspectionReceipt, processed: number, total: number) =>
            sendProgress(event.sender, channels.onCollectionInspectionProgress, {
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
  ipcMain.handle(channels.inspectCollectionRom, (event, id: unknown, job: unknown) =>
    inspect(event, parseCollectionRomId(id), parseCollectionJob(job), 'rom')
  );
  ipcMain.handle(channels.inspectCollectionSystem, (event, id: unknown, job: unknown) =>
    inspect(event, parseCollectionSystem(id), parseCollectionJob(job), 'system')
  );
  ipcMain.handle(channels.cancelCollectionInspection, (event, job: unknown) =>
    jobs.cancel(event.sender.id, job)
  );
  ipcMain.handle(channels.getCollectionIdentification, (_event, id: unknown) =>
    operations.run('Collection identification', () =>
      identification.evaluateRom(parseCollectionRomId(id), shutdown)
    )
  );
  ipcMain.handle(channels.compareCollectionRom, (_event, id: unknown, datId: unknown) =>
    operations.run('Collection comparison', () =>
      identification.compareRom(parseCollectionRomId(id), parseCollectionId(datId), shutdown)
    )
  );
}
