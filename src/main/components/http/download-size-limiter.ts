import type { Transform } from 'node:stream';
import { verificationStream } from '../streams/verification-stream';
import { ResponseBodyError } from './response-body-error';

export type DownloadOptions = {
  maxBytes: number;
  signal?: AbortSignal;
  onProgress?: (processed: number, total: number | null) => void;
};

export class DownloadSizeLimiter {
  private bytes = 0;
  public readonly stream: Transform;

  constructor(options: DownloadOptions, total: number | null) {
    this.stream = verificationStream((chunk) => {
      this.bytes += chunk.length;
      if (this.bytes > options.maxBytes) {
        throw new ResponseBodyError('too-large');
      }
      options.onProgress?.(this.bytes, total);
    });
  }

  public get processedBytes(): number {
    return this.bytes;
  }
}
