import { createReadStream } from 'node:fs';
import { addAbortSignal, pipeline, Readable, type Transform } from 'node:stream';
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
