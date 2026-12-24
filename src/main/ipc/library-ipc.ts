import type { Dialog, IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { RomRepository } from '../../domain/repositories/rom';
import type { GameRepository } from '../../domain/repositories/game';
import type { LibraryReader, RomFileReader } from '../contracts/library';
import { isFilenameSegment } from '../components/filesystem/filename';
import type { LibraryService, RomScanService, LibraryOperations } from '../services/library';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isAbsoluteDirectoryPath } from './validation';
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
  library: Pick<LibraryService, 'queryLibrary'>;
  scanner: Pick<RomScanService, 'scanFolder'>;
  roms: RomRepository & RomFileReader;
  reader: Pick<LibraryReader, 'statistics' | 'listGames' | 'findGame'>;
  games: GameRepository;
}

export function registerLibraryIpc(
  { library, scanner, roms, reader, games }: LibraryIpcDependencies,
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
      queries.run(event.sender, jobId, (signal) => library.queryLibrary(query, signal))
    );
  });
  ipcMain.handle(channels.cancelLibraryQuery, (event, jobId: unknown) =>
    queries.cancel(event.sender.id, jobId)
  );
  ipcMain.handle(channels.getLibraryStatistics, () => reader.statistics());
  ipcMain.handle(channels.getRomFiles, (_event, romId: unknown) => roms.fileDetails(parseRomId(romId)));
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
      return roms.relocate(romId, directory, entryName).toData();
    }
  );
  ipcMain.handle(channels.removeRoms, (_event, ids: unknown) => {
    operations.assertIdle();
    return roms.remove(parseRomIds(ids));
  });
  ipcMain.handle(channels.assignRomSystem, (_event, systemId: unknown, ids: unknown) => {
    operations.assertIdle();
    return roms.assignSystem(parseSystemId(systemId), parseRomIds(ids));
  });
  ipcMain.handle(channels.listGameGroups, () => reader.listGames());
  ipcMain.handle(channels.createGameGroup, (_event, title: unknown, ids: unknown) => {
    operations.assertIdle();
    const game = games.createGame(parseGameTitle(title), parseRomIds(ids));
    const group = reader.findGame(game.id);
    if (!group) {
      throw new Error('Game group not found.');
    }
    return group;
  });
  ipcMain.handle(channels.renameGameGroup, (_event, id: unknown, title: unknown) => {
    operations.assertIdle();
    const game = games.renameGame(parseRecordId(id), parseGameTitle(title));
    const group = reader.findGame(game.id);
    if (!group) {
      throw new Error('Game group not found.');
    }
    return group;
  });
  ipcMain.handle(channels.setGameGroup, (_event, id: unknown, ids: unknown) => {
    operations.assertIdle();
    return games.setGame(id === null ? null : parseRecordId(id), parseRomIds(ids));
  });
  ipcMain.handle(channels.removeGameGroup, (_event, id: unknown) => {
    operations.assertIdle();
    return games.removeGame(parseRecordId(id));
  });
}
