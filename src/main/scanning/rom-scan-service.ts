import { setImmediate } from 'node:timers/promises';
import type { ScanProgress } from '../../contracts/library/rom-scan';
import type { RomScanReceipt } from '../../contracts/library/library-api';
import type { RomRepository } from '../../domain/repositories/rom';
import type { RomScanner, ScanOptions } from '.';
import { throwIfCancelled } from '../components/cancellation';

/** Commit a completed logical scan, never a cancelled or failed discovery. */
export class RomScanService {

  constructor(
    private readonly repository: Pick<RomRepository, 'register'> &
      Partial<Pick<RomRepository, 'inspectionInventory'>>,
    private readonly scanner: Pick<RomScanner, 'scan'>
  ) {}

  // Public methods

  public async scanFolder(folder: string, systemId: string, options?: ScanOptions): Promise<RomScanReceipt> {
    const registeredFiles = new Set(this.repository.inspectionInventory?.().keys());
    let latest: ScanProgress | undefined;
    const result = await this.scanner.scan(folder, systemId, {
      ...options,
      registeredFiles,
      onProgress: (progress) => {
        latest = progress;
        options?.onProgress?.(progress);
      }
    });
    if (latest) {
      options?.onProgress?.({ ...latest, phase: 'registering' });
    }
    await setImmediate();
    throwIfCancelled(options?.signal, 'Scan cancelled.');
    return { ...result, roms: this.repository.register(result.roms).map((rom) => rom.toData()) };
  }

}
