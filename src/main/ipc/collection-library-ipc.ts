import type { Dialog, IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { RomData } from '../../domain/model/rom';
import type { CollectionFileDetails } from '../../contracts/collection';
import type { CollectionLibraryStatistics, GameGroup } from '../../contracts/collection-library';
import { isFilenameSegment } from '../components/filesystem/filename';
import type { CollectionLibraryService, CollectionScanService, LibraryOperations } from '../services/library';
import { RendererJobs, sendProgress } from './renderer-jobs';
import { isAbsoluteDirectoryPath } from './validation';
import {
  parseCollectionId,
  parseCollectionJob,
  parseCollectionQuery,
  parseCollectionRomId,
  parseCollectionRomIds,
  parseCollectionSystem,
  parseCollectionTitle
} from './collection-validation';

interface CollectionLibraryIpcDependencies {
  library: Pick<CollectionLibraryService, 'queryLibrary'>;
  scanner: Pick<CollectionScanService, 'scanFolder'>;
  roms: {
    fileDetails(romId: string): CollectionFileDetails[];
    relocate(romId: string, directory: string, entryName: string): RomData;
    remove(romIds: readonly string[]): number;
  };
  groups: {
    statistics(): CollectionLibraryStatistics;
    assignSystem(systemId: string, romIds: readonly string[]): number;
    listGames(): GameGroup[];
    createGame(title: string, romIds: readonly string[]): GameGroup;
    renameGame(id: number, title: string): GameGroup;
    setGame(id: number | null, romIds: readonly string[]): number;
    removeGame(id: number): boolean;
  };
}

export function registerCollectionLibraryIpc(
  { library, scanner, roms, groups }: CollectionLibraryIpcDependencies,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  const queries = new RendererJobs(
    { busy: 'A collection query is running.', destroyed: 'Query sender is unavailable.' },
    shutdown
  );
  const scans = new RendererJobs(
    { busy: 'A collection scan is running.', destroyed: 'Scan sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.queryCollection, (event, raw: unknown, rawJob: unknown) => {
    const query = parseCollectionQuery(raw);
    const jobId = parseCollectionJob(rawJob);
    return operations.run('Collection query', () =>
      queries.run(event.sender, jobId, (signal) => library.queryLibrary(query, signal))
    );
  });
  ipcMain.handle(channels.cancelCollectionQuery, (event, jobId: unknown) =>
    queries.cancel(event.sender.id, jobId)
  );
  ipcMain.handle(channels.getCollectionStatistics, () => groups.statistics());
  ipcMain.handle(channels.getCollectionFiles, (_event, romId: unknown) =>
    roms.fileDetails(parseCollectionRomId(romId))
  );
  ipcMain.handle(channels.chooseCollectionFolder, async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  ipcMain.handle(channels.scanCollection, (event, folder: unknown, rawSystem: unknown, rawJob: unknown) => {
    if (!isAbsoluteDirectoryPath(folder)) {
      throw new Error('Invalid collection directory.');
    }
    const systemId = parseCollectionSystem(rawSystem);
    const jobId = parseCollectionJob(rawJob);
    return operations.run('Collection scan', () =>
      scans.run(event.sender, jobId, (signal) =>
        scanner.scanFolder(folder, systemId, {
          signal,
          onProgress: (progress) =>
            sendProgress(event.sender, channels.onCollectionScanProgress, { jobId, progress })
        })
      )
    );
  });
  ipcMain.handle(channels.cancelCollectionScan, (event, jobId: unknown) =>
    scans.cancel(event.sender.id, jobId)
  );
  ipcMain.handle(
    channels.relocateCollectionRom,
    (_event, rawRomId: unknown, directory: unknown, entryName: unknown) => {
      const romId = parseCollectionRomId(rawRomId);
      if (
        !isAbsoluteDirectoryPath(directory) ||
        typeof entryName !== 'string' ||
        entryName.length > 255 ||
        !isFilenameSegment(entryName)
      ) {
        throw new Error('Invalid collection relocation target.');
      }
      operations.assertIdle();
      return roms.relocate(romId, directory, entryName);
    }
  );
  ipcMain.handle(channels.removeCollectionRoms, (_event, ids: unknown) => {
    operations.assertIdle();
    return roms.remove(parseCollectionRomIds(ids));
  });
  ipcMain.handle(channels.setCollectionSystem, (_event, systemId: unknown, ids: unknown) => {
    operations.assertIdle();
    return groups.assignSystem(parseCollectionSystem(systemId), parseCollectionRomIds(ids));
  });
  ipcMain.handle(channels.listGameGroups, () => groups.listGames());
  ipcMain.handle(channels.createGameGroup, (_event, title: unknown, ids: unknown) => {
    operations.assertIdle();
    return groups.createGame(parseCollectionTitle(title), parseCollectionRomIds(ids));
  });
  ipcMain.handle(channels.renameGameGroup, (_event, id: unknown, title: unknown) => {
    operations.assertIdle();
    return groups.renameGame(parseCollectionId(id), parseCollectionTitle(title));
  });
  ipcMain.handle(channels.setGameGroup, (_event, id: unknown, ids: unknown) => {
    operations.assertIdle();
    return groups.setGame(id === null ? null : parseCollectionId(id), parseCollectionRomIds(ids));
  });
  ipcMain.handle(channels.removeGameGroup, (_event, id: unknown) => {
    operations.assertIdle();
    return groups.removeGame(parseCollectionId(id));
  });
}
