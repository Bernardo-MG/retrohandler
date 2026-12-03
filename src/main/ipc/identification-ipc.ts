import type { Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import type { IdentificationService } from '../identification';
import type { CollectionInfo } from '../../shared';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isCollectionPath, isJobId } from './validation';

export function registerIdentificationIpc(
  identification: Pick<IdentificationService, 'importDat' | 'identifyCollection'>,
  collections: { listCollections(): CollectionInfo[] },
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>
): void {
  const jobs = new RendererJobs({
    busy: 'Identification is already running.',
    destroyed: 'Identification sender is no longer available.'
  });
  let busy = false;

  async function importDat() {
    if (busy) {
      throw new Error('Identification or DAT import is already running.');
    }
    busy = true;
    try {
      const selection = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Logiqx DAT XML', extensions: ['dat', 'xml'] }]
      });
      if (selection.canceled || !selection.filePaths[0]) {
        return null;
      }
      return await identification.importDat(selection.filePaths[0]);
    } finally {
      busy = false;
    }
  }

  async function run(event: IpcMainInvokeEvent, source: unknown, jobId: unknown) {
    if (!isCollectionPath(source) || !isJobId(jobId)) {
      throw new Error('Invalid identification request.');
    }
    if (!collections.listCollections().some((collection) => collection.rootPath === source)) {
      throw new Error('Collection not found.');
    }
    if (busy) {
      throw new Error('Identification or DAT import is already running.');
    }
    const sender = event.sender;
    busy = true;
    try {
      return await jobs.run(sender, jobId, (signal) =>
        identification.identifyCollection(source, {
          signal,
          onProgress: (progress) =>
            sendProgress(sender, channels.onIdentificationProgress, { jobId, progress })
        })
      );
    } finally {
      busy = false;
    }
  }

  function cancel(event: IpcMainInvokeEvent, jobId: unknown): boolean {
    return jobs.cancel(event.sender.id, jobId);
  }

  ipcMain.handle(channels.importDat, importDat);
  ipcMain.handle(channels.identifyCollection, run);
  ipcMain.handle(channels.cancelIdentification, cancel);
}
