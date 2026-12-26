import path from 'node:path';
import type { LibraryExportReader } from './library-export-reader';
import type { RomExportEntry } from '../plugins/capabilities';
import { MAX_EXPORT_ENTRIES, type ExportOptions } from '../../contracts/plugins/export';
import { FileDestination } from '../components/filesystem/file-destination';

/** A complete, stable selection, never a partial page. */
export type ExportLibrary = {
  selectExportEntries(systemId: string | null): RomExportEntry[] | Promise<RomExportEntry[]>;
};

/** Prepare validated export options and protect ROM sources. */
export class ExportInputPreparer {

  constructor(
    private readonly library: ExportLibrary,
    private readonly sources: Pick<LibraryExportReader, 'protectedRoots'>
  ) {}

  // Public methods

  public async prepare(
    options: ExportOptions
  ): Promise<{ entries: RomExportEntry[]; destination: FileDestination }> {
    const capturedRoots = new Set(this.protectedRoots());
    const destination = new FileDestination(options.destination, {
      roots: () => [...capturedRoots, ...this.protectedRoots()],
      message: 'Export destination overlaps a ROM source.'
    });
    const entries = await this.library.selectExportEntries(options.systemId);
    if (entries.length > MAX_EXPORT_ENTRIES) {
      throw new Error('Export selection exceeds the 250,000 entry limit.');
    }
    for (const entry of entries) {
      const root = entry.path;
      if (!path.isAbsolute(root)) {
        throw new Error('Invalid ROM containing directory.');
      }
      capturedRoots.add(root);
    }
    await destination.validateProtection();
    return { entries, destination };
  }

  // Private methods

  private protectedRoots(): string[] {
    const roots = this.sources.protectedRoots();
    if (roots.some((root) => !path.isAbsolute(root))) {
      throw new Error('Invalid ROM containing directory.');
    }
    return roots;
  }

}
