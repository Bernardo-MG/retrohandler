import { isOneOf } from '../../../contracts/validation';
import {
  COLLECTION_IDENTIFICATION_STATUSES,
  type Identification
} from '../../../domain/model/identification';
import { COMPLETENESS_STATUSES } from '../../../domain/model/completeness';
import type {
  CollectionBrowseQuery,
  CollectionLibraryEntry,
  CollectionLibraryPage,
  CollectionLibraryRecord
} from '../../../contracts/collection-library';
import type {
  CollectionIdentificationReader,
  CollectionLibraryReader
} from '../../contracts/collection-library';
import { throwIfCancelled } from '../../utils/cancellation';

/** Calculate identification from current observations rather than storing a second status. */
export class CollectionLibraryService {
  constructor(
    private readonly library: CollectionLibraryReader,
    private readonly identification: CollectionIdentificationReader
  ) {}

  public async queryLibrary(
    query: CollectionBrowseQuery,
    signal?: AbortSignal
  ): Promise<CollectionLibraryPage<CollectionLibraryEntry>> {
    const { identification, completeness, ...selection } = query;
    if (
      (identification != null && !isOneOf(identification, COLLECTION_IDENTIFICATION_STATUSES)) ||
      (completeness != null && !isOneOf(completeness, COMPLETENESS_STATUSES))
    ) {
      throw new Error('Invalid collection identification filter.');
    }
    throwIfCancelled(signal);
    const items: CollectionLibraryEntry[] = [];
    if (identification == null && completeness == null) {
      const page = this.library.queryLibrary(selection);
      for (const record of page.items) {
        items.push(this.entry(record, await this.evaluate(record.id, signal)));
      }
      return { items, total: page.total };
    }

    // Snapshot the sorted candidate IDs before awaiting filesystem observations. An exact
    // filtered total requires evaluating all candidates, but only one page of rows is retained.
    const ids = this.library.matchingRomIds(selection);
    let total = 0;
    for (const id of ids) {
      const result = await this.evaluate(id, signal);
      if (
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
    return { items, total };
  }

  private async evaluate(romId: string, signal?: AbortSignal): Promise<Identification> {
    throwIfCancelled(signal);
    const result = await this.identification.evaluateRom(romId, signal);
    throwIfCancelled(signal);
    return result;
  }

  private entry(record: CollectionLibraryRecord, result: Identification): CollectionLibraryEntry {
    return { ...record, identificationStatus: result.status, completeness: result.completeness };
  }
}
