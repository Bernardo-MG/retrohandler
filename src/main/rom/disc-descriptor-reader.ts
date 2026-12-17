import path from 'node:path';
import { lstat } from 'node:fs/promises';
import { readRegular } from '../components/filesystem/file-reader';
import { childOf } from '../components/filesystem/paths';

const MAX_DESCRIPTOR_BYTES = 1024 * 1024;
const CUE_TRACK = /^\s*FILE\s+(?:"([^"]+)"|([^\s]+))\s+/i;
const GDI_TRACK = /^\s*\d+\s+\d+\s+\d+\s+\d+\s+(?:"([^"]+)"|(\S+))\s+\d+/i;

/** Read bounded descriptor references without opening any referenced file. */
export class DiscDescriptorReader {
  public supports(filename: string): boolean {
    return /\.(cue|gdi)$/i.test(filename);
  }

  public isPlaylist(filename: string): boolean {
    return /\.m3u8?$/i.test(filename);
  }

  public async readTracks(filename: string): Promise<Set<string>> {
    const references = await this.readReferences(filename);
    return new Set(
      [...references].filter((name) => this.isLocalName(name)).map((name) => name.toLowerCase())
    );
  }

  /** Preserve reference spelling and directory components for logical ROM discovery. */
  public async readReferences(filename: string): Promise<Set<string>> {
    const info = await lstat(filename);
    if (info.size > MAX_DESCRIPTOR_BYTES) {
      throw new Error('Disc descriptor exceeds 1 MiB.');
    }
    const content = await readRegular(filename, MAX_DESCRIPTOR_BYTES);
    if (content === null) {
      throw new Error('Disc descriptor unavailable.');
    }
    const extension = path.extname(filename).toLowerCase();
    const lines = content
      .toString('utf8')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/);
    if (this.isPlaylist(filename)) {
      return this.parsePlaylist(lines);
    }
    return this.parseTracks(extension, lines);
  }

  /** Resolve a reference without allowing absolute paths or escapes from the ROM boundary. */
  public resolveReference(root: string, descriptor: string, reference: string): string {
    if (
      !reference ||
      /[\0:]/.test(reference) ||
      path.win32.isAbsolute(reference) ||
      path.posix.isAbsolute(reference)
    ) {
      throw new Error(`Invalid descriptor reference in ${descriptor}: ${reference}`);
    }
    const target = path.resolve(path.dirname(descriptor), reference.replace(/[/\\]/g, path.sep));
    if (!childOf(root, target)) {
      throw new Error(`Descriptor reference escapes directory boundary: ${reference}`);
    }
    return target;
  }

  private parsePlaylist(lines: readonly string[]): Set<string> {
    const references = new Set<string>();
    for (const line of lines) {
      const value = line.trim();
      if (value && !value.startsWith('#')) {
        references.add(value);
      }
    }
    return references;
  }

  private parseTracks(extension: string, lines: readonly string[]): Set<string> {
    if (extension !== '.cue' && extension !== '.gdi') {
      return new Set();
    }
    const pattern = extension === '.cue' ? CUE_TRACK : GDI_TRACK;
    const tracks = new Set<string>();
    for (const line of extension === '.cue' ? lines : lines.slice(1)) {
      const match = pattern.exec(line);
      const name = match?.[1] ?? match?.[2];
      if (name) {
        tracks.add(name);
      }
    }
    return tracks;
  }

  private isLocalName(name: string): boolean {
    return (
      name !== '.' &&
      name !== '..' &&
      name === path.posix.basename(name) &&
      name === path.win32.basename(name)
    );
  }
}
