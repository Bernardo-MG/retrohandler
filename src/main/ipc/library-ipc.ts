import type { IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import { registerScanIpc } from './scan-ipc';
import type {
  BulkSystemSelection,
  RomSourceInfo,
  LibraryPage,
  LibraryQuery,
  SystemCount
} from '../../shared';
import type { FileSystemLibraryService, LibraryOperations } from '../services/library';
import {
  parseBulkSelection,
  parseRomSource,
  parseLibraryQuery,
  parseSystemOverride
} from './library-validation';

interface LibraryIpcDependencies {
  scanner: FileSystemLibraryService;
  operations: LibraryOperations;
  romSources: {
    listRomSources(): RomSourceInfo[];
    removeRomSource(source: string): void;
  };
  roms: {
    listSystems(): SystemCount[];
    queryLibrary(query: LibraryQuery): LibraryPage;
  };
  systemOverrides: {
    bulkAssignSystem(selection: BulkSystemSelection, systemOverride: string | null): number;
  };
}

export function registerLibraryIpc(
  { scanner, operations, romSources, roms, systemOverrides }: LibraryIpcDependencies,
  ipcMain: Pick<IpcMain, 'handle'>,
  shutdown: AbortSignal
): void {
  registerScanIpc(scanner, operations, ipcMain, shutdown);
  ipcMain.handle(channels.bulkAssignSystem, (_event, selection: unknown, systemOverride: unknown) => {
    operations.assertIdle();
    return systemOverrides.bulkAssignSystem(
      parseBulkSelection(selection),
      parseSystemOverride(systemOverride)
    );
  });
  ipcMain.handle(channels.listRomSources, () => romSources.listRomSources());
  ipcMain.handle(channels.listSystems, () => roms.listSystems());
  ipcMain.handle(channels.queryLibrary, (_event, query: unknown) =>
    roms.queryLibrary(parseLibraryQuery(query))
  );
  ipcMain.handle(channels.removeRomSource, (_event, source: unknown) => {
    operations.assertIdle();
    return romSources.removeRomSource(parseRomSource(source));
  });
}
