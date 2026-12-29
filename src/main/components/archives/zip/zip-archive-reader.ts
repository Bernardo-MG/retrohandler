import { RegularFileIdentity } from '../../filesystem/regular-file-identity';
import { open, type FileHandle } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { throwIfCancelled } from '../../cancellation';
import { readExactly } from '../../filesystem/binary-reader';
import type { ArchiveEntry } from '../archive-entry';
import { ARCHIVE_EXTENSIONS, archiveExtension } from '../archive-formats';
import type { ArchiveLimits } from '../archive-limits';
import type { ArchiveReader, ArchiveFormatReader } from '../archive-reader';
import { ZipCentralDirectory } from './zip-central-directory';
import { UnsupportedZipFeatureError } from './unsupported-zip-feature-error';
import type { DirectoryEntry, ZipEntry } from './zip-entry';
import { ZipEntryStream } from './zip-entry-stream';

const LOCAL_SIGNATURE = 0x04034b50;

/** Restricted classic ZIP reader. Never uses an archive name as an output path. */
export class ZipArchiveReader implements ArchiveFormatReader {

  constructor(private readonly limits: ArchiveLimits) {}

  // Lifecycle hooks

  public async open(filename: string, entryName: string, signal?: AbortSignal): Promise<Readable> {
    throwIfCancelled(signal);
    if (entryName.endsWith('/')) {
      throw new Error('Cannot open a ZIP directory.');
    }
    const entry = await this.withCentralDirectory(
      filename,
      (directory, handle) => this.readLocalHeader(handle, directory.selectEntry(entryName), directory.offset),
      signal
    );
    throwIfCancelled(signal);
    return ZipEntryStream.open(filename, entry, signal);
  }

  // Public methods

  public async list(filename: string, signal?: AbortSignal): Promise<ArchiveEntry[]> {
    throwIfCancelled(signal);
    return this.withCentralDirectory(
      filename,
      (directory) => {
        throwIfCancelled(signal);
        return Array.from(directory.entries(), (entry) => ({
          name: entry.name,
          size: entry.size,
          directory: entry.name.endsWith('/')
        }));
      },
      signal
    );
  }

  public async supports(filename: string, signal?: AbortSignal): Promise<boolean> {
    throwIfCancelled(signal);
    if (archiveExtension(filename) !== ARCHIVE_EXTENSIONS.zip) {
      return false;
    }
    try {
      return await this.withCentralDirectory(
        filename,
        (directory) => directory.supportsEntries(signal),
        signal
      );
    } catch (error) {
      throwIfCancelled(signal);
      if (error instanceof UnsupportedZipFeatureError) {
        return false;
      }
      throw error;
    }
  }

  public async withArchive<T>(
    filename: string,
    consume: (reader: ArchiveReader, verifiedHandle?: boolean) => Promise<T>,
    signal?: AbortSignal,
    identity?: RegularFileIdentity
  ): Promise<{ result: T } | undefined> {
    throwIfCancelled(signal);
    if (archiveExtension(filename) !== ARCHIVE_EXTENSIONS.zip) {
      return undefined;
    }
    const handle = await open(filename, 'r');
    try {
      if (identity && !RegularFileIdentity.sameVersion(identity.stats, await handle.stat())) {
        throw new Error('Archive changed during reading.');
      }
      let directory: ZipCentralDirectory;
      try {
        directory = await ZipCentralDirectory.read(handle, this.limits, signal);
        if (!directory.supportsEntries(signal)) {
          return undefined;
        }
      } catch (error) {
        throwIfCancelled(signal);
        if (error instanceof UnsupportedZipFeatureError) {
          return undefined;
        }
        throw error;
      }
      const reader: ArchiveReader = {
        list: async () =>
          Array.from(directory.entries(), (entry) => ({
            name: entry.name,
            size: entry.size,
            directory: entry.name.endsWith('/')
          })),
        open: async (_filename, name, entrySignal) => {
          throwIfCancelled(entrySignal);
          if (name.endsWith('/')) {
            throw new Error('Cannot open a ZIP directory.');
          }
          const entry = await this.readLocalHeader(handle, directory.selectEntry(name), directory.offset);
          return ZipEntryStream.openHandle(handle, entry, entrySignal);
        }
      };
      const result = await consume(reader, !!identity);
      if (identity && !RegularFileIdentity.sameVersion(identity.stats, await handle.stat())) {
        throw new Error('Archive changed during reading.');
      }
      throwIfCancelled(signal);
      return { result };
    } finally {
      await handle.close();
    }
  }

  // Private methods

  private async readLocalHeader(
    handle: FileHandle,
    entry: DirectoryEntry,
    directoryOffset: number
  ): Promise<ZipEntry> {
    const header = await readExactly(handle, 30, entry.offset, 'Invalid ZIP local header.');
    if (header.readUInt32LE(0) !== LOCAL_SIGNATURE) {
      throw new Error('Invalid ZIP local header.');
    }
    if (header.readUInt16LE(8) !== entry.method || header.readUInt16LE(6) & 1) {
      throw new Error('ZIP header mismatch.');
    }
    const nameLength = header.readUInt16LE(26);
    const start = entry.offset + 30 + nameLength + header.readUInt16LE(28);
    if (
      start + entry.compressed > directoryOffset ||
      (entry.method === 0 && entry.compressed !== entry.size)
    ) {
      throw new Error('ZIP data boundaries are invalid.');
    }
    const localName = await readExactly(handle, nameLength, entry.offset + 30, 'Invalid ZIP local filename.');
    if (localName.toString('utf8') !== entry.name) {
      throw new Error('ZIP header mismatch.');
    }
    return { start, compressed: entry.compressed, size: entry.size, crc: entry.crc, method: entry.method };
  }

  private async withCentralDirectory<T>(
    filename: string,
    read: (directory: ZipCentralDirectory, handle: FileHandle) => T | Promise<T>,
    signal?: AbortSignal
  ): Promise<T> {
    const handle = await open(filename, 'r');
    try {
      return await read(await ZipCentralDirectory.read(handle, this.limits, signal), handle);
    } finally {
      await handle.close();
    }
  }

}
