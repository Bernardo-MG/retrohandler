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

interface LibraryIpcDependencies {
  scanner: Pick<FileSystemLibraryService, 'scanFolder'>;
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
  ipcMain.handle(channels.listSystems, () => roms.listSystems());
  ipcMain.handle(channels.queryLibrary, (_event, query: unknown) =>
    roms.queryLibrary(parseLibraryQuery(query))
  );
  ipcMain.handle(channels.removeRomSource, (_event, source: unknown) =>
    romSources.removeRomSource(parseRomSource(source))
  );
}
