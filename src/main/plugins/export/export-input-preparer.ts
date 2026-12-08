import type { LibraryEntry, LibraryPage, LibraryQuery } from '../../../shared';
import type { ExportOptions } from '../../../contracts/plugins/export';
import type { RomSourceRepository } from '../../contracts/persistence';
import { FileDestination } from '../../components/file-operations/file-destination';

export type ExportLibrary = {
  queryLibrary(query: LibraryQuery): LibraryPage | Promise<LibraryPage>;
};

const PAGE_SIZE = 200;
const MAX_ENTRIES = 250000;

/** Prepare validated export options and protect ROM sources. */
export class ExportInputPreparer {
  constructor(
    private readonly library: ExportLibrary,
    private readonly sources: Pick<RomSourceRepository, 'listRomSources'>
  ) {}

  public async prepare(
    options: ExportOptions
  ): Promise<{ entries: LibraryEntry[]; destination: FileDestination }> {
    const destination = new FileDestination(options.destination);
    const entries = await this.readSelectedEntries(options.systemId);
    await this.validateDestination(destination, entries);
    return { entries, destination };
  }

  public async validateDestination(
    destination: FileDestination,
    entries: readonly LibraryEntry[]
  ): Promise<void> {
    const roots = new Set(this.sources.listRomSources().map((source) => source.rootPath));
    for (const entry of entries) {
      roots.add(entry.source);
    }
    await destination.validateAgainst([...roots], 'Export destination overlaps a ROM source.');
  }

  private async readSelectedEntries(systemId: string | null): Promise<LibraryEntry[]> {
    const entries: LibraryEntry[] = [];
    while (true) {
      const page = await this.library.queryLibrary({
        search: '',
        systemId,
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
