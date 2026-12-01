import { Transform, type TransformCallback } from 'node:stream';
import { StreamSizeVerifier } from '../streams/stream-size-verifier';

export class ExtractionVerifier extends Transform {
  private readonly verifier: StreamSizeVerifier;

  constructor(
    private readonly expectedSize: number,
    private readonly onProgress?: (processed: number, total: number) => void
  ) {
    super();
    this.verifier = new StreamSizeVerifier(expectedSize, {
      invalidSize: 'Invalid archive entry size.',
      invalidChunk: 'Archive entry stream must contain bytes.',
      oversized: 'Archive entry exceeds declared size.',
      truncated: 'Truncated archive entry.'
    });
  }

  public override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    try {
      this.verifier.accept(chunk);
      this.onProgress?.(this.verifier.size, this.expectedSize);
      callback(null, chunk);
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public override _flush(callback: TransformCallback): void {
    try {
      this.verifier.assertComplete();
      callback();
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
