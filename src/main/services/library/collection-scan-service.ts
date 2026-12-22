import type { CollectionScanReceipt } from '../../../contracts/collection-api';
import type { CollectionRegistration } from '../../../domain/repositories/registration';
import type { LogicalRomScanner, ScanOptions } from '../../scanner';
import { throwIfCancelled } from '../../utils/cancellation';

/** Commit a completed logical scan, never a cancelled or failed discovery. */
export class CollectionScanService {
  constructor(
    private readonly repository: CollectionRegistration,
    private readonly scanner: Pick<LogicalRomScanner, 'scan'>
  ) {}

  public async scanFolder(
    folder: string,
    systemId: string,
    options?: ScanOptions
  ): Promise<CollectionScanReceipt> {
    const result = await this.scanner.scan(folder, systemId, options);
    throwIfCancelled(options?.signal, 'Scan cancelled.');
    return { ...result, roms: this.repository.register(result.roms) };
  }
}
