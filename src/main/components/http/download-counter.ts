import { Transform, type TransformCallback } from 'node:stream';
import { ResponseBodyError } from './response-body-error';

export type DownloadOptions = {
  maxBytes: number;
  signal?: AbortSignal;
  onProgress?: (processed: number, total: number | null) => void;
};

export class DownloadCounter extends Transform {
  public processed = 0;

  constructor(
    private readonly options: DownloadOptions,
    private readonly total: number | null
  ) {
    super();
  }

  public override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    this.processed += chunk.length;
    if (this.processed > this.options.maxBytes) {
      callback(new ResponseBodyError('too-large'));
      return;
    }
    try {
      this.options.onProgress?.(this.processed, this.total);
      callback(null, chunk);
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
