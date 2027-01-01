import type { IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { RomValidationQueries } from './rom/rom-validation-queries';
import type { LibraryOperations } from '../library/library-operations';
import { parseRecordId, parseRomId } from '../ipc/validation';
import type { CartridgeValidationService } from './rom/cartridge-validation-service';

export function registerValidationIpc(
  service: Pick<CartridgeValidationService, 'validate' | 'validateCatalogue' | 'isEligible'>,
  queries: Pick<RomValidationQueries, 'summary'>,
  ipcMain: Pick<IpcMain, 'handle'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  ipcMain.handle(channels.validateCartridge, (_event, romId: unknown, datId: unknown) =>
    operations.run('Cartridge validation', () =>
      service.validate(parseRomId(romId), parseRecordId(datId), shutdown)
    )
  );
  ipcMain.handle(channels.validateDatCatalogue, (_event, datId: unknown) =>
    operations.run('DAT matching', () => service.validateCatalogue(parseRecordId(datId), shutdown))
  );
  ipcMain.handle(channels.getRomValidationSummary, (_event, value: unknown) => {
    const romId = parseRomId(value);
    return queries.summary(romId, service.isEligible(romId));
  });
}
