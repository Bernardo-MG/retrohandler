import type { Readable } from 'node:stream';
import { throwIfCancelled } from '../../../utils/cancellation';
import type { ArchiveEntry } from '../archive-entry';
import { ARCHIVE_EXTENSIONS, archiveExtension } from '../archive-formats';
import type { ArchiveFormatReader } from '../archive-reader';
import { resolveSevenZipExecutable } from './seven-zip-executable';
import { parse7ZipListing } from './seven-zip-listing-parser';
import { SevenZipExtractor } from './seven-zip-extractor';

/** List and stream supported archives using the configured 7-Zip executable. */
export class SevenZipArchiveReader implements ArchiveFormatReader {
  private readonly extractor: SevenZipExtractor;

  constructor(executable = resolveSevenZipExecutable()) {
    this.extractor = new SevenZipExtractor(executable);
  }

  public async supports(filename: string, signal?: AbortSignal): Promise<boolean> {
    throwIfCancelled(signal);
    const normalized = archiveExtension(filename);
    return (
      normalized === ARCHIVE_EXTENSIONS.zip ||
      normalized === ARCHIVE_EXTENSIONS.rar ||
      normalized === ARCHIVE_EXTENSIONS.sevenZip
    );
  }

  public async list(filename: string, signal?: AbortSignal): Promise<ArchiveEntry[]> {
    return parse7ZipListing(await this.extractor.list(filename, signal));
  }

  public async open(filename: string, entryName: string, signal?: AbortSignal): Promise<Readable> {
    return this.extractor.extract(filename, entryName, signal);
  }
}
