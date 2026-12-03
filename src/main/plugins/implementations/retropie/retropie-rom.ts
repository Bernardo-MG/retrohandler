import path from 'node:path';
import type { LibraryEntry } from '../../../../shared';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';
import { isFilenameSegment } from '../../../components/filesystem/filename';
import { retroPiePaths } from './retropie-paths';
import type { RetroPiePlatformResolver } from './retropie-platform-resolver';

type RomDestination = {
  system: string;
  filename: string;
  relativeDestination: string;
};

/** Determine the RetroPie ROM reference, or explain why it cannot be exported. */
export function resolveRetroPieRom(
  entry: Pick<LibraryEntry, 'system' | 'relativePath'>,
  platforms: RetroPiePlatformResolver
): RomDestination | { warning: string } {
  const system = platforms.resolve(entry.system);
  if (!system) {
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
