import { createReadStream } from 'node:fs';
import { addAbortSignal, compose, Readable, type Transform } from 'node:stream';
import { crc32, createInflateRaw } from 'node:zlib';
import { StreamSizeVerifier } from '../../streams/stream-size-verifier';
import type { ZipEntry } from './zip-entry';

/** Open, decompress and verify one ZIP entry. */
export class ZipEntryStream {
  public static open(filename: string, entry: ZipEntry, signal?: AbortSignal): Readable {
    const verifier = this.createVerifier(entry);
    // Empty entries have no inclusive byte range but still need integrity checks.
    const source =
      entry.compressed === 0
        ? Readable.from([])
        : createReadStream(filename, {
            start: entry.start,
            end: entry.start + entry.compressed - 1,
            signal
          });
    // Expose a distinct stream boundary: the verifier belongs to the decompression pipeline,
    // while the composed stream can safely become the source of a consumer pipeline.
    const output =
      entry.method === 8 ? compose(source, createInflateRaw(), verifier) : compose(source, verifier);
    // Awaiting callers may attach their consumer after an early stream error.
    output.on('error', () => undefined);
    return signal ? addAbortSignal(signal, output) : output;
  }

  private static createVerifier(entry: ZipEntry): Transform {
    const size = new StreamSizeVerifier(entry.size, {
      invalidSize: 'ZIP integrity check failed.',
      invalidChunk: 'ZIP integrity check failed.',
      oversized: 'ZIP entry exceeds declared size.',
      truncated: 'ZIP integrity check failed.'
    });
    let checksum = 0;
    return size.createStream(
      (chunk) => {
        checksum = crc32(chunk, checksum);
      },
      () => {
        if (checksum !== entry.crc) {
          throw new Error('ZIP integrity check failed.');
        }
      }
    );
  }
}
