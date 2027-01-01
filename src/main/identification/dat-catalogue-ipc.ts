import { isAbsoluteDirectoryPath } from '../ipc/validation';
import type { Dialog, IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { DatCatalogueService } from './dat/dat-catalogue-service';
import type { LibraryOperations } from '../library/library-operations';
import { parseRecordId, parseSystemId } from '../ipc/validation';

import { DAT_COVERAGE_STATUSES, type DatCoverageStatus } from '../../contracts/dat-browse';
import { isRecord, isText, isIntegerInRange } from '../../contracts/validation';

export function registerDatCatalogueIpc(
  catalogues: Pick<
    DatCatalogueService,
    | 'assignDatSystem'
    | 'listDats'
    | 'queryDatGames'
    | 'getDatCoverage'
    | 'getDatGame'
    | 'importDat'
    | 'removeDat'
    | 'renameDat'
  >,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>,
  operations: LibraryOperations,
  shutdown: AbortSignal,
  hasSystem: (id: string) => boolean
): void {
  ipcMain.handle(channels.listDatCatalogues, () => catalogues.listDats());
  ipcMain.handle(channels.queryDatGames, (_event, query: unknown) => {
    if (
      !isRecord(query) ||
      (query.coverage !== undefined && !DAT_COVERAGE_STATUSES.some((status) => status === query.coverage)) ||
      !isText(query.search, 1024) ||
      query.search.includes('\0') ||
      !isIntegerInRange(query.offset, 0, Number.MAX_SAFE_INTEGER) ||
      !isIntegerInRange(query.limit, 1, 500)
    ) {
      throw new Error('Invalid DAT game query.');
    }
    return catalogues.queryDatGames({
      datId: parseRecordId(query.datId),
      search: query.search,
      coverage: query.coverage as DatCoverageStatus | undefined,
      offset: query.offset,
      limit: query.limit
    });
  });
  ipcMain.handle(channels.getDatCoverage, (_event, id: unknown) =>
    catalogues.getDatCoverage(parseRecordId(id))
  );
  ipcMain.handle(channels.getDatGame, (_event, id: unknown) => catalogues.getDatGame(parseRecordId(id)));
  ipcMain.handle(channels.chooseDatFile, async () => {
    const selection = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Logiqx DAT XML', extensions: ['dat', 'xml'] }]
    });
    return selection.canceled ? null : (selection.filePaths[0] ?? null);
  });
  ipcMain.handle(
    channels.importDatCatalogue,
    (_event, filename: unknown, system: unknown, replace: unknown) =>
      operations.run('DAT import', async () => {
        const systemId = parseSystemId(system);
        if (!hasSystem(systemId)) {
          throw new Error('Unknown system ID.');
        }
        if (!isAbsoluteDirectoryPath(filename) || typeof replace !== 'boolean') {
          throw new Error('Invalid DAT import parameters.');
        }
        return catalogues.importDat(filename, systemId, replace, shutdown);
      })
  );
  ipcMain.handle(channels.assignDatSystem, (_event, id: unknown, system: unknown) => {
    operations.assertIdle();
    const systemId = parseSystemId(system);
    if (!hasSystem(systemId)) {
      throw new Error('Unknown system ID.');
    }
    return catalogues.assignDatSystem(parseRecordId(id), systemId);
  });
  ipcMain.handle(channels.renameDatCatalogue, (_event, id: unknown, name: unknown) => {
    operations.assertIdle();
    if (!isText(name, 250) || !name.trim() || name.includes('\0')) {
      throw new Error('Invalid DAT catalogue name.');
    }
    return catalogues.renameDat(parseRecordId(id), name);
  });
  ipcMain.handle(channels.removeDatCatalogue, (_event, id: unknown) => {
    operations.assertIdle();
    return catalogues.removeDat(parseRecordId(id));
  });
}
