import path from 'node:path';
import type { LibraryEntry } from '../../../../shared';
import { isExportFolderMapping } from '../../../../contracts/plugins/export';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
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
  constructor(
    private readonly overrides: Readonly<Record<string, string>>,
    private readonly catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    private readonly mappings: Readonly<Partial<Record<string, string>>> = defaultMappings
  ) {}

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
    if (['.rar', '.7z'].includes(path.extname(filename).toLowerCase())) {
      return {
        warning: `RetroPie emulator compatibility not established for ${entry.relativePath}; convert to a supported format first.`
      };
    }
    return { system, filename, relativeDestination: path.posix.join(retroPiePaths.system(system), filename) };
  }

  private lookupPlatform(system: string): string | undefined {
    if (Object.hasOwn(this.overrides, system)) {
      return this.overrides[system];
    }
    const resolved = this.catalogue.lookup(system);
    return resolved && Object.hasOwn(this.mappings, resolved.id) ? this.mappings[resolved.id] : undefined;
  }
}
