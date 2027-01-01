import { parseRomId, parseRecordId, parseSystemId, parseJobId } from '../ipc/validation';
import path from 'node:path';
import { childOf } from '../components/filesystem/paths';
import { romRelativePath } from '../../domain/model/rom-relative-path';
import type { Dialog, IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { LibraryService } from './library-service';
import type { RomScanService } from '../scanning/rom-scan-service';
import type { LibraryOperations } from './library-operations';
import type { GameGroupService } from './game-group-service';
import { RendererJobs, sendProgress } from '../ipc/renderer-jobs';
import { isAbsoluteDirectoryPath } from '../ipc/validation';
import {
  parseEntryPoints,
  parseDisks,
  parseLibraryQuery,
  parseRomIds,
  parseGameTitle
} from './library-validation';

interface LibraryIpcDependencies {
  library: Pick<
    LibraryService,
    | 'queryLibrary'
    | 'statistics'
    | 'entryPointsForRom'
    | 'disksForRom'
    | 'directoryForRom'
    | 'updateLaunchPaths'
    | 'remove'
    | 'assignSystem'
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
  ipcMain.handle(channels.getRomEntryPoints, (_event, romId: unknown) =>
    library.entryPointsForRom(parseRomId(romId))
  );
  ipcMain.handle(channels.getRomDisks, (_event, romId: unknown) => library.disksForRom(parseRomId(romId)));
  ipcMain.handle(channels.chooseRomLaunchPaths, async (_event, romId: unknown) => {
    const id = parseRomId(romId);
    operations.assertIdle();
    const root = library.directoryForRom(id);
    const result = await dialog.showOpenDialog({
      defaultPath: root,
      properties: ['openFile', 'multiSelections']
    });
    if (result.canceled) {
      return [];
    }
    operations.assertIdle();
    if (library.directoryForRom(id) !== root) {
      throw new Error('ROM directory changed during selection.');
    }
    return [
      ...new Set(
        result.filePaths.map((file) => {
          if (!path.isAbsolute(file) || !childOf(root, file)) {
            throw new Error('Select files inside the registered ROM directory.');
          }
          return romRelativePath(path.relative(root, file));
        })
      )
    ];
  });
  ipcMain.handle(
    channels.updateRomLaunchPaths,
    (_event, romId: unknown, entries: unknown, disks: unknown) => {
      operations.assertIdle();
      library.updateLaunchPaths(parseRomId(romId), parseEntryPoints(entries), parseDisks(disks));
    }
  );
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
