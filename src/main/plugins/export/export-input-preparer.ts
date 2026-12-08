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
    const capturedRoots = new Set<string>();
    const destination = new FileDestination(options.destination, {
      roots: () => [...capturedRoots, ...this.sources.listRomSources().map((source) => source.rootPath)],
      message: 'Export destination overlaps a ROM source.'
    });
    const entries = await this.readSelectedEntries(options.systemId);
    for (const entry of entries) {
      capturedRoots.add(entry.source);
    }
    await destination.validateProtection();
    return { entries, destination };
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
