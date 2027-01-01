import { isAbsoluteDirectoryPath } from '../ipc/validation';
import type { Dialog, IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { IdentificationService } from '.';
import type { LibraryOperations } from '../library/library-operations';
import { parseRecordId, parseRomId, parseSystemId } from '../library/library-validation';

import { COMPLETENESS_STATUSES, type CompletenessStatus } from '../../domain/services/completeness-result';
import { isRecord, isText, isIntegerInRange } from '../../contracts/validation';

export function registerIdentificationIpc(
  identification: Pick<
    IdentificationService,
    | 'assignDatSystem'
    | 'listDats'
    | 'queryDatGames'
    | 'getDatCoverage'
    | 'getDatGame'
    | 'importDat'
    | 'removeDat'
    | 'evaluateRom'
    | 'compareRom'
  >,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>,
  operations: LibraryOperations,
  shutdown: AbortSignal,
  hasSystem: (id: string) => boolean
): void {
  ipcMain.handle(channels.listDatCatalogues, () => identification.listDats());
  ipcMain.handle(channels.queryDatGames, (_event, query: unknown) => {
    if (
      !isRecord(query) ||
      (query.coverage !== undefined && !COMPLETENESS_STATUSES.some((status) => status === query.coverage)) ||
      !isText(query.search, 1024) ||
      query.search.includes('\0') ||
      !isIntegerInRange(query.offset, 0, Number.MAX_SAFE_INTEGER) ||
      !isIntegerInRange(query.limit, 1, 500)
    ) {
      throw new Error('Invalid DAT game query.');
    }
    return identification.queryDatGames({
      datId: parseRecordId(query.datId),
      search: query.search,
      coverage: query.coverage as CompletenessStatus | undefined,
      offset: query.offset,
      limit: query.limit
    });
  });
  ipcMain.handle(channels.getDatCoverage, (_event, id: unknown) =>
    identification.getDatCoverage(parseRecordId(id))
  );
  ipcMain.handle(channels.getDatGame, (_event, id: unknown) => identification.getDatGame(parseRecordId(id)));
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
        return identification.importDat(filename, systemId, replace, shutdown);
      })
  );
  ipcMain.handle(channels.assignDatSystem, (_event, id: unknown, system: unknown) => {
    operations.assertIdle();
    const systemId = parseSystemId(system);
    if (!hasSystem(systemId)) {
      throw new Error('Unknown system ID.');
    }
    return identification.assignDatSystem(parseRecordId(id), systemId);
  });
  ipcMain.handle(channels.removeDatCatalogue, (_event, id: unknown) => {
    operations.assertIdle();
    return identification.removeDat(parseRecordId(id));
  });
  ipcMain.handle(channels.getRomIdentification, (_event, id: unknown) =>
    operations.run('ROM identification', () => identification.evaluateRom(parseRomId(id), shutdown))
  );
  ipcMain.handle(channels.compareRom, (_event, id: unknown, datId: unknown) =>
    operations.run('ROM comparison', () =>
      identification.compareRom(parseRomId(id), parseRecordId(datId), shutdown)
    )
  );
}
