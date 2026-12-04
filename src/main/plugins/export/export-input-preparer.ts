import path from 'node:path';
import type { LibraryEntry, LibraryPage, LibraryQuery } from '../../../shared';
import type { ExportOptions } from '../../../contracts/plugins/export';
import { FileDestination } from '../../components/file-operations/file-destination';

export type ExportLibrary = {
  queryLibrary(query: LibraryQuery): LibraryPage | Promise<LibraryPage>;
};

const PAGE_SIZE = 200;
const MAX_ENTRIES = 250000;

/** Validate shared inputs and protect source collections before export preparation. */
export class ExportInputPreparer {
  constructor(private readonly library: ExportLibrary) {}

  public async prepare(
    options: ExportOptions
  ): Promise<{ entries: LibraryEntry[]; destination: FileDestination }> {
    this.validateOptions(options);
    const entries = await this.readSelectedEntries(options.source);
    const destination = new FileDestination(options.destination);
    const protectedRoots = entries.map((entry) => entry.source);
    // Protect the selected collection even when it contains no indexed files.
    if (options.source) {
      protectedRoots.push(options.source);
    }
    await destination.validateAgainst(protectedRoots, 'Export destination overlaps a ROM collection.');
    return { entries, destination };
  }

  private validateOptions(options: ExportOptions): void {
    if (!path.isAbsolute(options.destination) || !options.destination.trim()) {
      throw new Error('Choose an absolute destination folder.');
    }
    if (options.source !== null && (!path.isAbsolute(options.source) || options.source.length > 4096)) {
      throw new Error('Invalid collection.');
    }
    const { overrides } = options;
    if (
      typeof options.includeArtwork !== 'boolean' ||
      !overrides ||
      typeof overrides !== 'object' ||
      Array.isArray(overrides)
    ) {
      throw new Error('Invalid export options.');
    }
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
        throw new Error('Library changed during export preview.');
      }
      entries.push(...page.items);
      if (entries.length >= page.total) {
        return entries;
      }
      if (!page.items.length) {
        throw new Error('Library changed during export preview.');
      }
    }
  }
}
