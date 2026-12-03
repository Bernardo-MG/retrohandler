import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import { registerScanIpc } from './scan-ipc';
import type {
  BulkSystemSelection,
  CollectionInfo,
  LibraryPage,
  LibraryQuery,
  SystemCount
} from '../../shared';
import type { FileSystemLibraryService } from '../services/library';
import {
  parseBulkSelection,
  parseCollection,
  parseLibraryQuery,
  parseSystemOverride
} from './library-validation';
import { isText } from './validation';

interface LibraryIpcDependencies {
  scanner: Pick<FileSystemLibraryService, 'scanFolder'>;
  collections: {
    listCollections(): CollectionInfo[];
    renameCollection(source: string, label: string): void;
    removeCollection(source: string): void;
  };
  roms: {
    listSystems(source: string | null): SystemCount[];
    queryLibrary(query: LibraryQuery): LibraryPage;
  };
  systemOverrides: {
    bulkAssignSystem(selection: BulkSystemSelection, systemOverride: string | null): number;
  };
}

export function registerLibraryIpc({
  scanner,
  collections,
  roms,
  systemOverrides
}: LibraryIpcDependencies): void {
  registerScanIpc(scanner);
  ipcMain.handle(channels.bulkAssignSystem, (_event, selection: unknown, systemOverride: unknown) =>
    systemOverrides.bulkAssignSystem(parseBulkSelection(selection), parseSystemOverride(systemOverride))
  );
  ipcMain.handle(channels.listCollections, () => collections.listCollections());
  ipcMain.handle(channels.listSystems, (_event, source: unknown) =>
    roms.listSystems(source === null ? null : parseCollection(source))
  );
  ipcMain.handle(channels.queryLibrary, (_event, query: unknown) =>
    roms.queryLibrary(parseLibraryQuery(query))
  );
  ipcMain.handle(channels.renameCollection, (_event, source: unknown, label: unknown) => {
    if (!isText(source, 4096) || !isText(label, 120)) {
      throw new Error('Invalid collection rename.');
    }
    return collections.renameCollection(source, label);
  });
  ipcMain.handle(channels.removeCollection, (_event, source: unknown) =>
    collections.removeCollection(parseCollection(source))
  );
}
