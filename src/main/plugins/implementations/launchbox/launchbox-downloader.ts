import { stat } from 'node:fs/promises';
import path from 'node:path';
import {
  ArchiveSource,
  extractArchiveEntry,
  selectEntryByBasename,
  type ArchiveReader
} from '../../../components/archives';
import { withTemporaryDirectory } from '../../../components/filesystem/temporary-directory';
import type { HttpClient } from '../../../components/http/http-client';
import { ResponseBodyError } from '../../../components/http/response-body-error';
import { throwIfCancelled } from '../../../utils/cancellation';
import type { CatalogueOperationControl } from '../../capabilities';
import type { LaunchBoxValidator } from './launchbox-refresh-info';

export const LAUNCHBOX_ARCHIVE_URL = 'https://gamesdb.launchbox-app.com/Metadata.zip';
export const MAX_LAUNCHBOX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;
const METADATA_FILENAME = 'Metadata.xml';

type DownloadResult = { kind: 'downloaded'; validator: LaunchBoxValidator | null } | { kind: 'unchanged' };

/** Acquires the remote catalogue XML without accessing game records or persistence. */
export class LaunchBoxDownloader {
  constructor(
    private readonly archive: ArchiveReader,
    private readonly http: HttpClient
  ) {}

  public async download(
    destination: string,
    control: CatalogueOperationControl,
    previous: LaunchBoxValidator | null = null
  ): Promise<DownloadResult> {
    throwIfCancelled(control.signal, 'LaunchBox update cancelled.');
    return withTemporaryDirectory('retrohandler-launchbox-archive-', async (folder) => {
      const archiveFile = path.join(folder, path.posix.basename(new URL(LAUNCHBOX_ARCHIVE_URL).pathname));
      const result = await this.downloadArchive(archiveFile, control, previous);
      if (result.kind === 'downloaded') {
        await this.extractArchive(archiveFile, destination, control);
      }
      return result;
    });
  }

  private async downloadArchive(
    destination: string,
    options: CatalogueOperationControl,
    previous: LaunchBoxValidator | null
  ): Promise<DownloadResult> {
    const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
    const signal = AbortSignal.any([options.signal, timeout]);
    let requestedUrl = LAUNCHBOX_ARCHIVE_URL;
    let conditional = false;
    const response = await this.http.getWithRedirects(LAUNCHBOX_ARCHIVE_URL, {
      signal,
      maxRedirects: MAX_REDIRECTS,
      assertUrl: (url) => this.assertOfficialUrl(url),
      headers: (url) => {
        requestedUrl = url.href;
        const headers = new Headers();
        if (previous?.url === requestedUrl) {
          const etag = this.validEtag(previous.etag);
          const lastModified = this.validLastModified(previous.lastModified);
          if (etag !== null) {
            headers.set('If-None-Match', etag);
          } else if (lastModified !== null) {
            headers.set('If-Modified-Since', lastModified);
          }
        }
        conditional = headers.has('If-None-Match') || headers.has('If-Modified-Since');
        return headers;
      }
    });
    if (response.status === 304 && conditional && (!response.url || response.url === requestedUrl)) {
      await response.body?.cancel().catch(() => undefined);
      throwIfCancelled(signal, 'LaunchBox download cancelled or timed out.');
      return { kind: 'unchanged' };
    }
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`LaunchBox download failed (HTTP ${response.status}).`);
    }
    const etag = this.validEtag(response.headers.get('etag'));
    const lastModified = this.validLastModified(response.headers.get('last-modified'));
    const validator =
      etag !== null || lastModified !== null
        ? { url: response.url || requestedUrl, etag, lastModified }
        : null;
    let bytes: number;
    try {
      bytes = await this.http.download(response, destination, {
        maxBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
        signal,
        onProgress: (processed, total) =>
          options.reportProgress({ phase: 'download', processed, total, unit: 'bytes' })
      });
    } catch (error) {
      if (error instanceof ResponseBodyError && error.reason === 'too-large') {
        throw new Error('LaunchBox archive exceeds download limit.');
      }
      throw error;
    }
    throwIfCancelled(signal, 'LaunchBox download cancelled or timed out.');
    if ((await stat(destination)).size !== bytes) {
      throw new Error('Incomplete LaunchBox archive download.');
    }
    return { kind: 'downloaded', validator };
  }

  private validEtag(value: string | null): string | null {
    return value !== null && value.length <= 1024 && /^(?:W\/)?"[!#-~]*"$/.test(value) ? value : null;
  }

  private validLastModified(value: string | null): string | null {
    if (value === null || value.length !== 29) {
      return null;
    }
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toUTCString() === value ? value : null;
  }

  private async extractArchive(
    filename: string,
    xml: string,
    options: CatalogueOperationControl
  ): Promise<void> {
    throwIfCancelled(options.signal, 'LaunchBox update cancelled.');
    const source = await ArchiveSource.resolve(this.archive, filename, options.signal);
    const entries = await source.list(options.signal);
    const selected = selectEntryByBasename(entries, METADATA_FILENAME);
    if (selected.kind === 'ambiguous') {
      throw new Error(`Ambiguous archive: multiple ${METADATA_FILENAME} files.`);
    }
    if (selected.kind === 'missing') {
      throw new Error(`${METADATA_FILENAME} was not found in the archive.`);
    }
    await extractArchiveEntry(source, selected.entry, xml, {
      signal: options.signal,
      onProgress: (processed, total) =>
        options.reportProgress({ phase: 'extract', processed, total, unit: 'bytes' })
    });
  }

  /** Never issue a redirected request to a non-LaunchBox host. */
  private assertOfficialUrl(url: URL): void {
    const officialHost = url.hostname === 'launchbox-app.com' || url.hostname.endsWith('.launchbox-app.com');
    if (url.protocol !== 'https:' || !officialHost || url.username || url.password || url.port) {
      throw new Error('Unsafe LaunchBox download redirect.');
    }
  }
}
