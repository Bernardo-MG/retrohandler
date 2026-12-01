import { Transform, type TransformCallback } from 'node:stream';
import { Crc32 } from '../../hashing/crc32';
import { StreamSizeVerifier } from '../../streams/stream-size-verifier';
import type { ZipEntry } from './zip-entry';

export class ZipEntryVerifier extends Transform {
  private readonly size: StreamSizeVerifier;
  private readonly checksum = new Crc32();

  constructor(private readonly entry: ZipEntry) {
    super();
    this.size = new StreamSizeVerifier(entry.size, {
      invalidSize: 'ZIP integrity check failed.',
      invalidChunk: 'ZIP integrity check failed.',
      oversized: 'ZIP entry exceeds declared size.',
      truncated: 'ZIP integrity check failed.'
    });
  }

  public override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    try {
      this.checksum.update(this.size.accept(chunk));
      callback(null, chunk);
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public override _flush(callback: TransformCallback): void {
    try {
      this.size.assertComplete();
      if (this.checksum.digest() !== this.entry.crc) {
        throw new Error('ZIP integrity check failed.');
      }
      callback();
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
