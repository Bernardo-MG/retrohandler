import type { Dialog, IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import { isFilenameSegment } from '../components/filesystem/filename';
import type { LibraryService } from './library-service';
import type { RomScanService } from '../scanning/rom-scan-service';
import type { LibraryOperations } from './library-operations';
import type { GameGroupService } from './game-group-service';
import { RendererJobs, sendProgress } from '../ipc/renderer-jobs';
import { isAbsoluteDirectoryPath } from '../ipc/validation';
import {
  parseRecordId,
  parseJobId,
  parseLibraryQuery,
  parseRomId,
  parseRomIds,
  parseSystemId,
  parseGameTitle
} from './library-validation';

interface LibraryIpcDependencies {
  library: Pick<
    LibraryService,
    'queryLibrary' | 'statistics' | 'fileDetails' | 'relocate' | 'remove' | 'assignSystem'
  >;
  scanner: Pick<RomScanService, 'scanFolder'>;
  groups: Pick<GameGroupService, 'create' | 'rename' | 'list' | 'assign' | 'remove'>;
}

export function registerLibraryIpc(
  { library, scanner, groups }: LibraryIpcDependencies,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  const queries = new RendererJobs(
    { busy: 'A library query is running.', destroyed: 'Query sender is unavailable.' },
    shutdown
  );
  const scans = new RendererJobs(
    { busy: 'A ROM scan is running.', destroyed: 'Scan sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.queryLibrary, (event, raw: unknown, rawJob: unknown) => {
    const query = parseLibraryQuery(raw);
    const jobId = parseJobId(rawJob);
    return operations.run('Library query', () =>
      queries.run(event.sender, jobId, (signal) =>
        library.queryLibrary(query, signal, (progress) =>
          sendProgress(event.sender, channels.onLibraryQueryProgress, { jobId, progress })
        )
      )
    );
  });
  ipcMain.handle(channels.cancelLibraryQuery, (event, jobId: unknown) =>
    queries.cancel(event.sender.id, jobId)
  );
  ipcMain.handle(channels.getLibraryStatistics, () => library.statistics());
  ipcMain.handle(channels.getRomFiles, (_event, romId: unknown) => library.fileDetails(parseRomId(romId)));
  ipcMain.handle(channels.chooseRomFolder, async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  ipcMain.handle(channels.scanRoms, (event, folder: unknown, rawSystem: unknown, rawJob: unknown) => {
    if (!isAbsoluteDirectoryPath(folder)) {
      throw new Error('Invalid ROM directory.');
    }
    const systemId = parseSystemId(rawSystem);
    const jobId = parseJobId(rawJob);
    return operations.run('ROM scan', () =>
      scans.run(event.sender, jobId, (signal) =>
        scanner.scanFolder(folder, systemId, {
          signal,
          onProgress: (progress) =>
            sendProgress(event.sender, channels.onRomScanProgress, { jobId, progress })
        })
      )
    );
  });
  ipcMain.handle(channels.cancelRomScan, (event, jobId: unknown) => scans.cancel(event.sender.id, jobId));
  ipcMain.handle(
    channels.relocateRom,
    (_event, rawRomId: unknown, directory: unknown, entryName: unknown) => {
      const romId = parseRomId(rawRomId);
      if (
        !isAbsoluteDirectoryPath(directory) ||
        typeof entryName !== 'string' ||
        entryName.length > 255 ||
        !isFilenameSegment(entryName)
      ) {
        throw new Error('Invalid ROM relocation target.');
      }
      operations.assertIdle();
      return library.relocate(romId, directory, entryName);
    }
  );
  ipcMain.handle(channels.removeRoms, (_event, ids: unknown) => {
    operations.assertIdle();
    return library.remove(parseRomIds(ids));
  });
  ipcMain.handle(channels.assignRomSystem, (_event, systemId: unknown, ids: unknown) => {
    operations.assertIdle();
    return library.assignSystem(parseSystemId(systemId), parseRomIds(ids));
  });
  ipcMain.handle(channels.listGameGroups, () => groups.list());
  ipcMain.handle(channels.createGameGroup, (_event, title: unknown, ids: unknown) => {
    operations.assertIdle();
    return groups.create(parseGameTitle(title), parseRomIds(ids));
  });
  ipcMain.handle(channels.renameGameGroup, (_event, id: unknown, title: unknown) => {
    operations.assertIdle();
    return groups.rename(parseRecordId(id), parseGameTitle(title));
  });
  ipcMain.handle(channels.setGameGroup, (_event, id: unknown, ids: unknown) => {
    operations.assertIdle();
    return groups.assign(id === null ? null : parseRecordId(id), parseRomIds(ids));
  });
  ipcMain.handle(channels.removeGameGroup, (_event, id: unknown) => {
    operations.assertIdle();
    return groups.remove(parseRecordId(id));
  });
}
