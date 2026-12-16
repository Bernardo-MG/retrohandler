import path from 'node:path';
import type { LibraryEntry } from '../../../../shared';
import type { CollectionExportEntry } from '../../../contracts/collection-export';
import { isFilenameSegment, isPortableFilename } from '../../../components/filesystem/filename';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';

export type RetroPieInput = LibraryEntry | CollectionExportEntry;

/** Resolve catalogue paths without accessing or changing the source filesystem. */
export class RetroPieReference {
  public readonly name: string;
  public readonly source: string;
  public readonly localPath: string;
  public readonly kind: 'game' | 'folder';
  public readonly files: readonly string[];

  constructor(entry: RetroPieInput) {
    if ('entryName' in entry) {
      this.name = entry.entryName;
      this.source = entry.path;
      if (!path.isAbsolute(entry.path) || !this.portable(entry.entryName) || !entry.files.length) {
        throw new Error(`Invalid ROM entry or empty physical inventory: ${entry.entryName}`);
      }
      this.localPath = path.join(entry.path, entry.entryName);
      this.files = entry.files.map(({ relativePath, filename }) => {
        const segments = relativePath === '.' ? [] : relativePath.split(path.sep);
        if (!this.portable(filename) || !segments.every((part) => this.portable(part))) {
          throw new Error(`Unsupported physical file path: ${relativePath}/${filename}`);
        }
        return [...segments, filename].join('/');
      });
      this.kind = this.files.includes(this.name) ? 'game' : 'folder';
      if (this.kind === 'folder' && this.files.some((file) => !file.startsWith(`${this.name}/`))) {
        throw new Error(`Physical file is outside the logical ROM entry: ${this.name}`);
      }
    } else {
      this.name = entry.filename;
      this.source = entry.source;
      this.localPath = path.join(entry.folder, entry.filename);
      this.kind = 'game';
      this.files = [this.name];
      if (!isFilenameSegment(this.name) || hasInvalidXmlChars(this.name)) {
        throw new Error(`Unsupported filename: ${this.name}`);
      }
    }
  }

  private portable(value: string): boolean {
    return isPortableFilename(value) && !hasInvalidXmlChars(value);
  }
}
