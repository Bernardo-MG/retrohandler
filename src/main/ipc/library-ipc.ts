import { ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import { registerScanIpc } from './scan-ipc';
import type {
  BulkSystemSelection,
  RomSourceInfo,
  LibraryPage,
  LibraryQuery,
  SystemCount
} from '../../shared';
import type { FileSystemLibraryService } from '../services/library';
import {
  parseBulkSelection,
  parseRomSource,
  parseLibraryQuery,
  parseSystemOverride
} from './library-validation';
import { isText } from './validation';

interface LibraryIpcDependencies {
  scanner: Pick<FileSystemLibraryService, 'scanFolder'>;
  romSources: {
    listRomSources(): RomSourceInfo[];
    renameRomSource(source: string, label: string): void;
    removeRomSource(source: string): void;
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
  romSources,
  roms,
  systemOverrides
}: LibraryIpcDependencies): void {
  registerScanIpc(scanner);
  ipcMain.handle(channels.bulkAssignSystem, (_event, selection: unknown, systemOverride: unknown) =>
    systemOverrides.bulkAssignSystem(parseBulkSelection(selection), parseSystemOverride(systemOverride))
  );
  ipcMain.handle(channels.listRomSources, () => romSources.listRomSources());
  ipcMain.handle(channels.listSystems, (_event, source: unknown) =>
    roms.listSystems(source === null ? null : parseRomSource(source))
  );
  ipcMain.handle(channels.queryLibrary, (_event, query: unknown) =>
    roms.queryLibrary(parseLibraryQuery(query))
  );
  ipcMain.handle(channels.renameRomSource, (_event, source: unknown, label: unknown) => {
    if (!isText(source, 4096) || !isText(label, 120)) {
      throw new Error('Invalid ROM source rename.');
    }
    return romSources.renameRomSource(source, label);
  });
  ipcMain.handle(channels.removeRomSource, (_event, source: unknown) =>
    romSources.removeRomSource(parseRomSource(source))
  );
}
