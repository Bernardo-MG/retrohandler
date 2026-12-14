import type { LibraryEntry } from '../../../shared';
import { MAX_EXPORT_ENTRIES, type ExportOptions } from '../../../contracts/plugins/export';
import type { RomSourceRepository } from '../../contracts/persistence';
import { FileDestination } from '../../components/file-operations/file-destination';

/** A complete, stable selection, never a partial page. */
export type ExportLibrary = {
  selectExportEntries(systemId: string | null): LibraryEntry[] | Promise<LibraryEntry[]>;
};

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
    const entries = await this.library.selectExportEntries(options.systemId);
    if (entries.length > MAX_EXPORT_ENTRIES) {
      throw new Error('Export selection exceeds the 250,000 entry limit.');
    }
    for (const entry of entries) {
      capturedRoots.add(entry.source);
    }
    await destination.validateProtection();
    return { entries, destination };
  }
}
