import type { IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { RomValidationRepository } from '../../domain/repositories/rom-validation';
import type { LibraryOperations } from '../library/library-operations';
import { parseRecordId, parseRomId } from '../library/library-validation';
import type { CartridgeValidationService } from './rom/cartridge-validation-service';

export function registerValidationIpc(
  service: Pick<CartridgeValidationService, 'validate'>,
  repository: Pick<RomValidationRepository, 'findForRom'>,
  ipc: Pick<IpcMain, 'handle'>,
  operations: LibraryOperations,
  shutdown: AbortSignal
): void {
  ipc.handle(channels.validateCartridge, (_event, romId: unknown, datId: unknown) =>
    operations.run('Cartridge validation', () =>
      service.validate(parseRomId(romId), parseRecordId(datId), shutdown)
    )
  );
  ipc.handle(channels.getRomValidations, (_event, romId: unknown) =>
    repository.findForRom(parseRomId(romId))
  );
}
