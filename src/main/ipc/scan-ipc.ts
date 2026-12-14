import { dialog, type IpcMain, type IpcMainInvokeEvent } from 'electron';
import { channels } from '../../ipc-channels';
import { isSystemId } from '../../contracts/system-id';
import type { ScanReceipt } from '../../shared';
import type { FileSystemLibraryService, LibraryOperations } from '../services/library';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isAbsoluteDirectoryPath, isJobId } from './validation';

export function registerScanIpc(
  scanner: FileSystemLibraryService,
  operations: LibraryOperations,
  ipcMain: Pick<IpcMain, 'handle'>,
  shutdown: AbortSignal
): void {
  const jobs = new RendererJobs(
    {
      busy: 'A scan is already running.',
      destroyed: 'Scan sender is no longer available.'
    },
    shutdown
  );

  async function chooseFolder(): Promise<string | null> {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  }

  async function scanIndexed(
    event: IpcMainInvokeEvent,
    folder: unknown,
    systemId: unknown,
    jobId: unknown
  ): Promise<ScanReceipt> {
    if (!isAbsoluteDirectoryPath(folder)) {
      throw new Error('Invalid folder.');
    }
    if (!isSystemId(systemId)) {
      throw new Error('Invalid system ID.');
    }
    if (!isJobId(jobId)) {
      throw new Error('Invalid scan ID.');
    }
    const sender = event.sender;
    const result = await operations.run('ROM scan', () =>
      jobs.run(sender, jobId, (signal) =>
        scanner.scanFolder(folder, systemId, {
          signal,
          onProgress: (progress) => sendProgress(sender, channels.onScanProgress, { jobId, progress })
        })
      )
    );
    return {
      source: result.source,
      systemId: result.systemId,
      gameCount: result.games.length,
      warningCount: result.warnings?.length ?? 0
    };
  }

  ipcMain.handle(channels.chooseRomFolder, chooseFolder);
  ipcMain.handle(channels.scanIndexedFolder, scanIndexed);
  ipcMain.handle(channels.cancelScan, (event, jobId: unknown) => jobs.cancel(event.sender.id, jobId));
}
