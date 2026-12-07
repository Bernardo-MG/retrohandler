import path from 'node:path';
import type { LibraryEntry } from '../../../../shared';
import { isExportFolderMapping } from '../../../../contracts/plugins/export';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import {
  ARCHIVE_EXTENSIONS,
  archiveExtension,
  isArchiveExtension
} from '../../../components/archives/archive-formats';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';
import { isFilenameSegment } from '../../../components/filesystem/filename';
import { retroPiePaths } from './retropie-paths';
import defaultMappings from './default-mappings.json';

type RomDestination = {
  system: string;
  filename: string;
  relativeDestination: string;
};

/** Resolve configured systems and ROM destinations for one RetroPie export. */
export class RetroPiePlatformResolver {
  private readonly overrides: Readonly<Record<string, string>>;
  private readonly mappings: Readonly<Partial<Record<string, string>>>;

  constructor(
    overrides: Readonly<Record<string, string>>,
    private readonly catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, string>>> = defaultMappings
  ) {
    this.overrides = Object.assign(Object.create(null), overrides);
    this.mappings = Object.assign(Object.create(null), mappings);
  }

  /** Determine the RetroPie ROM reference, or explain why it cannot be exported. */
  public resolveRom(
    entry: Pick<LibraryEntry, 'system' | 'relativePath'>
  ): RomDestination | { warning: string } {
    const system = this.lookupPlatform(entry.system);
    if (!isExportFolderMapping(system)) {
      return { warning: `Unmapped system: ${entry.system}` };
    }
    const filename = path.win32.basename(entry.relativePath);
    if (!isFilenameSegment(filename) || hasInvalidXmlChars(filename)) {
      return { warning: `Unsupported filename: ${entry.relativePath}` };
    }
    const extension = archiveExtension(filename);
    if (isArchiveExtension(extension) && extension !== ARCHIVE_EXTENSIONS.zip) {
      return {
        warning: `RetroPie emulator compatibility not established for ${entry.relativePath}; convert to a supported format first.`
      };
    }
    return { system, filename, relativeDestination: path.posix.join(retroPiePaths.system(system), filename) };
  }

  private lookupPlatform(system: string): string | undefined {
    if (system in this.overrides) {
      return this.overrides[system];
    }
    const id = this.catalogue.lookup(system)?.id;
    return id ? this.mappings[id] : undefined;
  }
}
