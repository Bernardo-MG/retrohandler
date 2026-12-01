import { createReadStream } from 'node:fs';
import { addAbortSignal, pipeline, type Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';
import { ZipEntryVerifier } from './zip-entry-verifier';
import type { ZipEntry } from './zip-entry';

export function openEntry(filename: string, entry: ZipEntry, signal?: AbortSignal): Readable {
  const verifier = new ZipEntryVerifier(entry);
  const source = createReadStream(filename, {
    start: entry.start,
    end: entry.start + entry.compressed - 1,
    signal
  });
  // Awaiting callers may attach their consumer after an early stream error.
  verifier.on('error', () => undefined);
  const output = signal ? addAbortSignal(signal, verifier) : verifier;
  const finish = (error: NodeJS.ErrnoException | null): void => {
    if (error) {
      output.destroy(error);
    }
  };
  if (entry.method === 8) {
    pipeline(source, createInflateRaw(), output, finish);
  } else {
    pipeline(source, output, finish);
  }
  return output;
}
