import { createReadStream } from 'node:fs';
import { addAbortSignal, pipeline, type Readable, type Transform } from 'node:stream';
import { createInflateRaw } from 'node:zlib';
import { Crc32 } from '../../hashing/crc32';
import { StreamSizeVerifier } from '../../streams/stream-size-verifier';
import { verificationStream } from '../../streams/verification-stream';
import type { ZipEntry } from './zip-entry';

/** Open, decompress and verify one ZIP entry. */
export class ZipEntryStream {
  public static open(filename: string, entry: ZipEntry, signal?: AbortSignal): Readable {
    const verifier = this.createVerifier(entry);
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

  private static createVerifier(entry: ZipEntry): Transform {
    const size = new StreamSizeVerifier(entry.size, {
      invalidSize: 'ZIP integrity check failed.',
      invalidChunk: 'ZIP integrity check failed.',
      oversized: 'ZIP entry exceeds declared size.',
      truncated: 'ZIP integrity check failed.'
    });
    const checksum = new Crc32();
    return verificationStream(
      (chunk) => checksum.update(size.accept(chunk)),
      () => {
        size.assertComplete();
        if (checksum.digest() !== entry.crc) {
          throw new Error('ZIP integrity check failed.');
        }
      }
    );
  }
}
