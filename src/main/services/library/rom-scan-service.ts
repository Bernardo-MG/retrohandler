import type { RomScanReceipt } from '../../../contracts/library-api';
import type { RomRepository } from '../../../domain/repositories/rom';
import type { RomScanner, ScanOptions } from '../../scanner';
import { throwIfCancelled } from '../../utils/cancellation';

/** Commit a completed logical scan, never a cancelled or failed discovery. */
export class RomScanService {
  constructor(
    private readonly repository: Pick<RomRepository, 'register'>,
    private readonly scanner: Pick<RomScanner, 'scan'>
  ) {}

  public async scanFolder(folder: string, systemId: string, options?: ScanOptions): Promise<RomScanReceipt> {
    const result = await this.scanner.scan(folder, systemId, options);
    throwIfCancelled(options?.signal, 'Scan cancelled.');
    return { ...result, roms: this.repository.register(result.roms).map((rom) => rom.toData()) };
  }
}
