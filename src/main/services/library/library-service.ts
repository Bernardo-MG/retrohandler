import type { ScanResult } from '../../../shared';
import { RomScanner, type ScanOptions } from '../../scanner';
import { throwIfCancelled } from '../../utils/cancellation';
import type { ScanRepository } from '../../contracts/persistence';

/** A cancelled or failed scan never changes the persisted library. */
export class FileSystemLibraryService {
  constructor(
    private readonly repository: ScanRepository,
    private readonly scanner: Pick<RomScanner, 'scan'> = new RomScanner()
  ) {}

  public async scanFolder(folder: string, systemId: string, options?: ScanOptions): Promise<ScanResult> {
    const result = await this.scanner.scan(folder, systemId, options);
    throwIfCancelled(options?.signal, 'Scan cancelled.');
    this.repository.saveScan(result);
    return result;
  }
}
