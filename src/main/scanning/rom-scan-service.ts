import path from 'node:path';
import type { FileInspection } from '../../domain/model/rom-file';
import type { RomContentInspector } from '../identification/rom/content-inspector';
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
    private readonly scanner: Pick<RomScanner, 'scan'>,
    private readonly inspector?: Pick<RomContentInspector, 'inspectNew'>
  ) {}

  // Public methods

  public async scanFolder(folder: string, systemId: string, options?: ScanOptions): Promise<RomScanReceipt> {
    const inventory = this.repository.inspectionInventory?.();
    const pending = new Set<string>();
    for (const file of inventory?.values() ?? []) {
      if (
        this.inspector &&
        file.inspectionStatus !== 'inspected' &&
        file.inspectionStatus !== 'unsupported'
      ) {
        pending.add(file.romId);
      }
    }
    const registeredFiles = new Set<string>();
    for (const [filename, file] of inventory ?? []) {
      if (!pending.has(file.romId)) {
        registeredFiles.add(filename);
      }
    }
    let latest: ScanProgress | undefined;
    const result = await this.scanner.scan(folder, systemId, {
      ...options,
      registeredFiles,
      onProgress: (progress) => {
        latest = progress;
        options?.onProgress?.(progress);
      }
    });
    let inspections: Map<string, FileInspection> | undefined;
    if (this.inspector && inventory) {
      inspections = new Map();
      const key = (filename: string) =>
        process.platform === 'win32' ? path.normalize(filename).toLowerCase() : path.normalize(filename);
      const jobs = new Map<
        string,
        { path: string; entryName: string; relativePath: string; filename: string }
      >();
      for (const rom of result.roms) {
        for (const filename of rom.files) {
          throwIfCancelled(options?.signal);
          const existing = inventory.get(key(filename));
          if (existing?.inspectionStatus !== 'inspected' && existing?.inspectionStatus !== 'unsupported') {
            jobs.set(key(filename), {
              path: rom.path,
              entryName: rom.entryName,
              relativePath: path.relative(rom.path, path.dirname(filename)) || '.',
              filename: path.basename(filename)
            });
          }
        }
      }
      const queue = [...jobs];
      const inspector = this.inspector;
      const collected = inspections;
      const directories = new Map<string, Promise<string>>();
      let next = 0;
      let processed = 0;
      let failed = false;
      const worker = async () => {
        try {
          while (!failed && next < queue.length) {
            throwIfCancelled(options?.signal);
            const [filename, location] = queue[next++];
            const inspection = await inspector.inspectNew(location, options?.signal, directories);
            collected.set(filename, inspection);
            processed++;
            if (latest && (processed % 25 === 0 || processed === queue.length)) {
              options?.onProgress?.({
                ...latest,
                phase: 'preparing',
                currentPath: filename,
                inspected: processed
              });
            }
          }
        } catch (error) {
          failed = true;
          throw error;
        }
      };
      const outcomes = await Promise.allSettled(Array.from({ length: Math.min(8, queue.length) }, worker));
      for (const outcome of outcomes) {
        if (outcome.status === 'rejected') {
          throw outcome.reason;
        }
      }
    }
    if (latest) {
      options?.onProgress?.({ ...latest, phase: 'registering' });
    }
    await setImmediate();
    throwIfCancelled(options?.signal, 'Scan cancelled.');
    return { ...result, roms: this.repository.register(result.roms, inspections).map((rom) => rom.toData()) };
  }

}
