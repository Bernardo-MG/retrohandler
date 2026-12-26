import type { Transform } from 'node:stream';
import { verificationStream } from './verification-stream';

type StreamSizeErrors = {
  invalidSize: string;
  invalidChunk: string;
  oversized: string;
  truncated: string;
};

/** Validate an exact byte count without retaining chunks or owning the stream. */
export class StreamSizeVerifier {

  public get size(): number {
    return this.processed;
  }

  private processed = 0;

  constructor(
    private readonly expectedSize: number,
    private readonly errors: StreamSizeErrors
  ) {
    if (!Number.isSafeInteger(expectedSize) || expectedSize < 0) {
      throw new Error(errors.invalidSize);
    }
  }

  // Public methods

  public accept(chunk: unknown): Uint8Array {
    if (!(chunk instanceof Uint8Array)) {
      throw new Error(this.errors.invalidChunk);
    }
    if (chunk.length > this.expectedSize - this.processed) {
      throw new Error(this.errors.oversized);
    }
    this.processed += chunk.length;
    return chunk;
  }

  public assertComplete(): void {
    if (this.processed !== this.expectedSize) {
      throw new Error(this.errors.truncated);
    }
  }

  /** Validate bytes before forwarding them, then check length before any final validation. */
  public createStream(onChunk?: (chunk: Uint8Array) => void, onComplete?: () => void): Transform {
    return verificationStream(
      (chunk) => {
        const bytes = this.accept(chunk);
        onChunk?.(bytes);
      },
      () => {
        this.assertComplete();
        onComplete?.();
      }
    );
  }

}
