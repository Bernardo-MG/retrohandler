import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { throwIfCancelled } from '../../utils/cancellation';
import { ExtractionVerifier } from './extraction-verifier';
import type { ArchiveEntry } from './archive-entry';
import type { ArchiveSource } from './archive-source';

export interface ExtractOptions {
  signal?: AbortSignal;
  onProgress?: (processed: number, total: number) => void;
}

/** Extract an entry to an explicit, new destination without trusting its archive path. */
export async function extractArchiveEntry(
  source: ArchiveSource,
  entry: ArchiveEntry,
  destination: string,
  options: ExtractOptions = {}
): Promise<void> {
  throwIfCancelled(options.signal);
  if (entry.directory) {
    throw new Error('Cannot extract an archive directory.');
  }
  const verifier = new ExtractionVerifier(entry.size, options.onProgress);
  await source.readEntry(
    entry,
    (stream) =>
      pipeline(stream, verifier, createWriteStream(destination, { flags: 'wx' }), { signal: options.signal }),
    options.signal
  );
}
