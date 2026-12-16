import type { CollectionRegistration, CollectionRom } from '../../contracts/collection';
import type { LogicalRomScanner, LogicalScanResult, ScanOptions } from '../../scanner';
import { throwIfCancelled } from '../../utils/cancellation';

export type CollectionScanReceipt = Omit<LogicalScanResult, 'roms'> & { roms: CollectionRom[] };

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
