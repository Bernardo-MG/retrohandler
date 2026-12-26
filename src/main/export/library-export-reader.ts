import type { RomExportEntry } from '../plugins/capabilities';

export interface LibraryExportReader {
  selectExportEntries(systemId: string | null): RomExportEntry[];
  /** All registered containing directories, not only the current export selection. */
  protectedRoots(): string[];
}
