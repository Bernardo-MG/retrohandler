import path from 'node:path';
import type { RomExportEntry } from '../../capabilities';
import { isPortableFilename } from '../../../components/filesystem/filename';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';
import { romRelativePath } from '../../../../domain/model/rom-relative-path';

/** Resolve registered launch paths without accessing or changing the source filesystem. */
export class RetroPieReference {

  public readonly paths: readonly string[];
  public readonly localPath: string;
  public readonly name: string;
  public readonly source: string;
  public readonly playlist: string | null;

  constructor(entry: RomExportEntry) {
    this.source = entry.path;
    if (!path.isAbsolute(entry.path)) {
      throw new Error(`Invalid ROM directory: ${entry.path}`);
    }
    const portable = (value: string): string => {
      const relative = romRelativePath(value);
      if (!relative.split('/').every((part) => isPortableFilename(part) && !hasInvalidXmlChars(part))) {
        throw new Error(`Unsupported ROM launch path: ${value}`);
      }
      // RetroPie references an archive as a file, not an executable inside it.
      if (
        relative
          .split('/')
          .slice(0, -1)
          .some((part) => /\.(zip|7z|rar)$/i.test(part))
      ) {
        throw new Error(`Unsupported archive member launch path: ${value}`);
      }
      return relative;
    };
    const entries = entry.entryPoints.map(({ relativePath }) => portable(relativePath));
    const disks = entry.disks
      .filter((disk) => disk.order !== null)
      .sort((left, right) => left.order! - right.order!)
      .map(({ relativePath }) => portable(relativePath));
    if (entries.length > 1 || (!entries.length && !disks.length)) {
      throw new Error(`ROM requires an unambiguous launch path: ${entry.title}`);
    }
    this.playlist = !entries.length && disks.length > 1 ? `${disks.join('\n')}\n` : null;
    if (this.playlist !== null && disks.some((disk) => disk.startsWith('#'))) {
      throw new Error(`Unsupported playlist member: ${entry.title}`);
    }
    const playlistName = `${entry.id}.m3u`;
    if (
      this.playlist !== null &&
      (!isPortableFilename(playlistName) ||
        disks.some((disk) => disk.toLowerCase() === playlistName.toLowerCase()))
    ) {
      throw new Error(`Invalid playlist name for ROM: ${entry.title}`);
    }
    this.name = entries[0] ?? (this.playlist === null ? disks[0] : portable(playlistName));
    this.localPath = path.join(entry.path, entries[0] ?? disks[0]);
    this.paths = [...new Set([this.name, ...entries, ...disks])];
  }

}
