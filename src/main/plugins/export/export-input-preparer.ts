import type { LibraryEntry, LibraryPage, LibraryQuery } from '../../../shared';
import type { ExportOptions } from '../../../contracts/plugins/export';
import { FileDestination } from '../../components/file-operations/file-destination';

export type ExportLibrary = {
  queryLibrary(query: LibraryQuery): LibraryPage | Promise<LibraryPage>;
};

const PAGE_SIZE = 200;
const MAX_ENTRIES = 250000;

/** Prepare validated export options and protect source collections. */
export class ExportInputPreparer {
  constructor(private readonly library: ExportLibrary) {}

  public async prepare(
    options: ExportOptions
  ): Promise<{ entries: LibraryEntry[]; destination: FileDestination }> {
    const destination = new FileDestination(options.destination);
    const entries = await this.readSelectedEntries(options.source);
    const protectedRoots = entries.map((entry) => entry.source);
    // Protect the selected collection even when it contains no indexed files.
    if (options.source) {
      protectedRoots.push(options.source);
    }
    await destination.validateAgainst(protectedRoots, 'Export destination overlaps a ROM collection.');
    return { entries, destination };
  }

  private async readSelectedEntries(source: string | null): Promise<LibraryEntry[]> {
    const entries: LibraryEntry[] = [];
    while (true) {
      const page = await this.library.queryLibrary({
        source,
        search: '',
        system: null,
        sort: 'name',
        descending: false,
        offset: entries.length,
        limit: PAGE_SIZE
      });
      if (page.total > MAX_ENTRIES || entries.length + page.items.length > MAX_ENTRIES) {
        throw new Error('Library changed during export preparation.');
      }
      entries.push(...page.items);
      if (entries.length >= page.total) {
        return entries;
      }
      if (!page.items.length) {
        throw new Error('Library changed during export preparation.');
      }
    }
  }
}
