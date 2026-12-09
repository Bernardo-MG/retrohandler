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

export const LAUNCHBOX_ARCHIVE_URL = 'https://gamesdb.launchbox-app.com/Metadata.zip';
export const MAX_LAUNCHBOX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const METADATA_FILENAME = 'Metadata.xml';

/** Acquires the remote catalogue XML without accessing game records or persistence. */
export class LaunchBoxDownloader {
  constructor(
    private readonly archive: ArchiveReader,
    private readonly http: HttpClient
  ) {}

  public async download(destination: string, control: CatalogueOperationControl): Promise<void> {
    throwIfCancelled(control.signal, 'LaunchBox update cancelled.');
    await withTemporaryDirectory('retrohandler-launchbox-archive-', async (folder) => {
      const archiveFile = path.join(folder, path.posix.basename(new URL(LAUNCHBOX_ARCHIVE_URL).pathname));
      await this.downloadArchive(archiveFile, control);
      await this.extractArchive(archiveFile, destination, control);
    });
  }

  private async downloadArchive(destination: string, options: CatalogueOperationControl): Promise<void> {
    const response = await this.http.getWithRedirects(LAUNCHBOX_ARCHIVE_URL, {
      signal: options.signal,
      maxRedirects: MAX_REDIRECTS,
      assertUrl: (url) => this.assertOfficialUrl(url)
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`LaunchBox download failed (HTTP ${response.status}).`);
    }
    let bytes: number;
    try {
      bytes = await this.http.download(response, destination, {
        maxBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
        signal: options.signal,
        onProgress: (processed, total) =>
          options.reportProgress({ phase: 'download', processed, total, unit: 'bytes' })
      });
    } catch (error) {
      if (error instanceof ResponseBodyError && error.reason === 'too-large') {
        throw new Error('LaunchBox archive exceeds download limit.');
      }
      throw error;
    }
    throwIfCancelled(options.signal, 'LaunchBox update cancelled.');
    if ((await stat(destination)).size !== bytes) {
      throw new Error('Incomplete LaunchBox archive download.');
    }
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
