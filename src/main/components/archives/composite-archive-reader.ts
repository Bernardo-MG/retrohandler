import type { RegularFileIdentity } from '../filesystem/regular-file-identity';
import type { Readable } from 'node:stream';
import { throwIfCancelled } from '../cancellation';
import type { ArchiveEntry } from './archive-entry';
import { archiveExtension } from './archive-formats';
import type { ArchiveFormatReader, ArchiveReader } from './archive-reader';

/** Select an archive backend in configured priority order. Never retry a failed operation. */
export class CompositeArchiveReader implements ArchiveReader {

  private readonly readers: readonly ArchiveFormatReader[];

  constructor(readers: readonly ArchiveFormatReader[]) {
    this.readers = [...readers];
  }

  // Lifecycle hooks

  public async open(filename: string, entryName: string, signal?: AbortSignal): Promise<Readable> {
    const reader = await this.readerFor(filename, signal);
    throwIfCancelled(signal);
    return reader.open(filename, entryName, signal);
  }

  // Public methods

  public async list(filename: string, signal?: AbortSignal): Promise<ArchiveEntry[]> {
    const reader = await this.readerFor(filename, signal);
    throwIfCancelled(signal);
    return reader.list(filename, signal);
  }

  public async withArchive<T>(
    filename: string,
    consume: (reader: ArchiveReader, verifiedHandle?: boolean) => Promise<T>,
    signal?: AbortSignal,
    identity?: RegularFileIdentity
  ): Promise<{ result: T }> {
    for (const reader of this.readers) {
      throwIfCancelled(signal);
      if (reader.withArchive) {
        const result = await reader.withArchive(filename, consume, signal, identity);
        if (result) {
          return result;
        }
      } else if (await reader.supports(filename, signal)) {
        return { result: await consume(reader) };
      }
    }
    throw new Error(`Unsupported archive format: ${archiveExtension(filename) || '(no extension)'}.`);
  }

  // Private methods

  private async readerFor(filename: string, signal?: AbortSignal): Promise<ArchiveFormatReader> {
    throwIfCancelled(signal);
    const extension = archiveExtension(filename);
    for (const reader of this.readers) {
      const supported = await reader.supports(filename, signal);
      throwIfCancelled(signal);
      if (supported) {
        return reader;
      }
    }
    throw new Error(`Unsupported archive format: ${extension || '(no extension)'}.`);
  }

}
