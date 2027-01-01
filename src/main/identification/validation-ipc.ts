import type { IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { RomValidationQueries } from './rom/rom-validation-queries';
import type { LibraryOperations } from '../library/library-operations';
import { RendererJobs, sendProgress } from '../ipc/renderer-jobs';
import { parseJobId, parseRecordId, parseRomId } from '../ipc/validation';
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
  const matching = new RendererJobs(
    { busy: 'DAT matching is running.', destroyed: 'Matching sender is unavailable.' },
    shutdown
  );
  ipcMain.handle(channels.validateDatCatalogue, (event, rawDatId: unknown, rawJobId: unknown) => {
    const datId = parseRecordId(rawDatId);
    const jobId = parseJobId(rawJobId);
    return operations.run('DAT matching', () =>
      matching.run(event.sender, jobId, (signal) =>
        service.validateCatalogue(datId, signal, (progress) =>
          sendProgress(event.sender, channels.onDatMatchingProgress, { jobId, progress })
        )
      )
    );
  });
  ipcMain.handle(channels.cancelDatMatching, (event, jobId: unknown) =>
    matching.cancel(event.sender.id, jobId)
  );
  ipcMain.handle(channels.getRomValidationSummary, (_event, value: unknown) => {
    const romId = parseRomId(value);
    return queries.summary(romId, service.isEligible(romId));
  });
}
