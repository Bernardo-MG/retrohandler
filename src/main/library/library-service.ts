import { setImmediate } from 'node:timers/promises';
import type { RomRepository } from '../../domain/repositories/rom';
import { isOneOf } from '../../contracts/validation';
import { IDENTIFICATION_STATUSES, type Identification } from '../../domain/services/identification-result';
import { COMPLETENESS_STATUSES } from '../../domain/services/completeness-result';
import { RELEASE_STATUSES, releaseStatus } from '../../contracts/library/library-browse';
import type {
  LibraryBrowseQuery,
  LibraryEntry,
  LibraryPage,
  LibraryRecord
} from '../../contracts/library/library-browse';
import type { RomIdentificationEvaluator, LibraryReader } from './library-ports';
import { throwIfCancelled } from '../components/cancellation';

/** Derive identification from recorded DAT validations rather than storing a second status. */
export class LibraryService {

  constructor(
    private readonly library: Pick<
      LibraryReader,
      'queryLibrary' | 'matchingRomIds' | 'findEntry' | 'statistics'
    >,
    private readonly identification: RomIdentificationEvaluator,
    private readonly roms: Pick<
      RomRepository,
      'remove' | 'assignSystem' | 'findRom' | 'entryPointsForRom' | 'disksForRom' | 'updateLaunchPaths'
    >
  ) {}

  // Public methods

  public assignSystem(systemId: string, ids: readonly string[]) {
    return this.roms.assignSystem(systemId, ids);
  }

  public entryPointsForRom(id: string) {
    return this.roms.entryPointsForRom(id);
  }

  public disksForRom(id: string) {
    return this.roms.disksForRom(id);
  }

  public directoryForRom(id: string): string {
    const rom = this.roms.findRom(id);
    if (!rom) {
      throw new Error('ROM not found in the library.');
    }
    return rom.toData().path;
  }

  public updateLaunchPaths(...args: Parameters<RomRepository['updateLaunchPaths']>) {
    this.roms.updateLaunchPaths(...args);
  }

  public async queryLibrary(
    query: LibraryBrowseQuery,
    signal?: AbortSignal,
    onProgress?: (progress: { processed: number; total: number }) => void
  ): Promise<LibraryPage<LibraryEntry>> {
    const { identification, completeness, status, ...selection } = query;
    if (
      (status != null && !isOneOf(status, RELEASE_STATUSES)) ||
      (identification != null && !isOneOf(identification, IDENTIFICATION_STATUSES)) ||
      (completeness != null && !isOneOf(completeness, COMPLETENESS_STATUSES))
    ) {
      throw new Error('Invalid library identification filter.');
    }
    throwIfCancelled(signal);
    const items: LibraryEntry[] = [];
    if (identification == null && completeness == null && status == null) {
      const page = this.library.queryLibrary(selection);
      const results = await this.identification.evaluateRoms(
        page.items.map((record) => record.id),
        signal
      );
      throwIfCancelled(signal);
      page.items.forEach((record, index) => items.push(this.entry(record, results[index])));
      return { items, total: page.total };
    }

    // Snapshot the sorted candidate IDs before evaluating recorded evidence. An exact
    // filtered total requires evaluating all candidates, but only one page of rows is retained.
    const ids = this.library.matchingRomIds(selection);
    let total = 0;
    let processed = 0;
    onProgress?.({ processed, total: ids.length });
    // Load bounded groups of recorded evidence while preserving sorted result order.
    for (let offset = 0; offset < ids.length; offset += 256) {
      throwIfCancelled(signal);
      const batch = ids.slice(offset, offset + 256);
      const results = await this.identification.evaluateRoms(batch, signal);
      throwIfCancelled(signal);
      for (const [index, result] of results.entries()) {
        const id = batch[index];
        processed++;
        if (processed % 50 === 0 || processed === ids.length) {
          onProgress?.({ processed, total: ids.length });
        }
        if (
          (status == null || releaseStatus(result.status, result.completeness) === status) &&
          (identification == null || result.status === identification) &&
          (completeness == null || (result.completeness?.status ?? 'unknown') === completeness)
        ) {
          if (total >= selection.offset && items.length < selection.limit) {
            const record = this.library.findEntry(id);
            if (!record) {
              throw new Error('ROM changed during the library query.');
            }
            items.push(this.entry(record, result));
          }
          total++;
        }
      }
      await setImmediate();
      throwIfCancelled(signal);
    }
    return { items, total };
  }

  public remove(ids: readonly string[]) {
    return this.roms.remove(ids);
  }

  public statistics() {
    return this.library.statistics();
  }

  // Private methods

  private entry(record: LibraryRecord, result: Identification): LibraryEntry {
    return { ...record, identificationStatus: result.status, completeness: result.completeness };
  }

}
