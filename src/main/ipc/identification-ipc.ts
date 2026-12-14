import type { Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import type { IdentificationService } from '../identification';
import { isSystemId } from '../../contracts/system-id';
import type { SystemCount } from '../../shared';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isJobId } from './validation';
import type { LibraryOperations } from '../services/library';

export function registerIdentificationIpc(
  identification: IdentificationService,
  roms: { listSystems(): SystemCount[] },
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog' | 'showMessageBox'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  const jobs = new RendererJobs(
    {
      busy: 'Identification is already running.',
      destroyed: 'Identification sender is no longer available.'
    },
    shutdown
  );

  async function importDat() {
    return operations.run('DAT import', async () => {
      const selection = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Logiqx DAT XML', extensions: ['dat', 'xml'] }]
      });
      if (selection.canceled || !selection.filePaths[0]) {
        return null;
      }
      return identification.importDat(selection.filePaths[0], async (name) => {
        const confirmation = await dialog.showMessageBox({
          type: 'warning',
          title: 'Replace DAT catalogue',
          message: `A DAT catalogue named "${name}" already exists.`,
          detail:
            'Replacing it removes its previous hash entries. Your ROM files and manually assigned metadata are not changed.',
          buttons: ['Cancel', 'Replace'],
          defaultId: 0,
          cancelId: 0,
          noLink: true
        });
        return confirmation.response === 1;
      });
    });
  }

  async function run(event: IpcMainInvokeEvent, systemId: unknown, jobId: unknown) {
    if (!isSystemId(systemId) || !isJobId(jobId)) {
      throw new Error('Invalid identification request.');
    }
    if (!roms.listSystems().some((system) => system.systemId === systemId)) {
      throw new Error('System not found in the library.');
    }
    const sender = event.sender;
    return operations.run('ROM identification', () =>
      jobs.run(sender, jobId, (signal) =>
        identification.identifySystem(systemId, {
          signal,
          onProgress: (progress) =>
            sendProgress(sender, channels.onIdentificationProgress, { jobId, progress })
        })
      )
    );
  }

  ipcMain.handle(channels.importDat, importDat);
  ipcMain.handle(channels.identifySystem, run);
  ipcMain.handle(channels.cancelIdentification, (event, jobId: unknown) =>
    jobs.cancel(event.sender.id, jobId)
  );
}
