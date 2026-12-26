import { createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { throwIfCancelled } from '../cancellation';
import { verificationStream } from '../streams/verification-stream';
import { ResponseBodyError } from './response-body-error';

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

type DownloadOptions = {
  maxBytes: number;
  signal?: AbortSignal;
  onProgress?: (processed: number, total: number | null) => void;
};

type RedirectOptions = {
  signal?: AbortSignal;
  maxRedirects: number;
  headers?: (url: URL) => HeadersInit;
  assertUrl: (url: URL) => void;
};

/** Network transport and bounded reads; providers choose URLs, status and redirect policies. */
export class HttpClient {

  constructor(private readonly request: typeof fetch = fetch) {}

  // Public methods

  /** The caller owns the temporary file and cleans it up after any failure. */
  public async download(response: Response, destination: string, options: DownloadOptions): Promise<number> {
    const body = await this.checkedBody(response, options.maxBytes);
    const expected = Number(response.headers.get('content-length'));
    const total = expected > 0 ? expected : null;
    let processed = 0;
    const limiter = verificationStream((chunk) => {
      processed = this.countBytes(processed, chunk.length, options.maxBytes);
      options.onProgress?.(processed, total);
    });
    await pipeline(
      Readable.fromWeb(body as import('node:stream/web').ReadableStream),
      limiter,
      createWriteStream(destination, { flags: 'wx' }),
      { signal: options.signal }
    );
    if ((await stat(destination)).size !== processed) {
      throw new Error('Incomplete HTTP download.');
    }
    throwIfCancelled(options.signal);
    return processed;
  }

  public get(url: string, options: RequestInit = {}): Promise<Response> {
    return this.request(url, options);
  }

  /** Follow only redirects accepted by the caller's URL policy. */
  public async getWithRedirects(
    initialUrl: string,
    options: RedirectOptions
  ): Promise<{ response: Response; url: string; requestHeaders: Headers }> {
    let url = new URL(initialUrl);
    for (let redirects = 0; redirects <= options.maxRedirects; redirects++) {
      throwIfCancelled(options.signal);
      options.assertUrl(url);
      const requestHeaders = new Headers(options.headers?.(url));
      const response = await this.get(url.href, {
        signal: options.signal,
        redirect: 'manual',
        headers: requestHeaders
      });
      try {
        throwIfCancelled(options.signal);
        if (response.url) {
          options.assertUrl(new URL(response.url));
        }
        if (!REDIRECT_STATUS_CODES.has(response.status)) {
          return { response, url: url.href, requestHeaders };
        }
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Invalid download redirect.');
        }
        url = new URL(location, url);
      } catch (error) {
        await response.body?.cancel().catch(() => undefined);
        throw error;
      }
      await response.body?.cancel().catch(() => undefined);
    }
    throw new Error('Too many download redirects.');
  }

  public async readBytes(response: Response, maxBytes: number): Promise<Buffer> {
    const body = await this.checkedBody(response, maxBytes);
    const reader = body.getReader();
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        size = this.countBytes(size, value.byteLength, maxBytes);
        chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks, size);
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      throw error;
    } finally {
      reader.releaseLock();
    }
  }

  public async readText(response: Response, maxBytes: number): Promise<string> {
    return (await this.readBytes(response, maxBytes)).toString('utf8');
  }

  // Private methods

  private async checkedBody(response: Response, maxBytes: number): Promise<ReadableStream<Uint8Array>> {
    if (Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new ResponseBodyError('too-large');
    }
    if (!response.body) {
      throw new ResponseBodyError('missing');
    }
    return response.body;
  }

  private countBytes(processed: number, chunkBytes: number, maxBytes: number): number {
    const size = processed + chunkBytes;
    if (size > maxBytes) {
      throw new ResponseBodyError('too-large');
    }
    return size;
  }

}
