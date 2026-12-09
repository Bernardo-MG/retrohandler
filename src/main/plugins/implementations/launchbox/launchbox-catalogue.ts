import { createReadStream } from 'node:fs';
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
import type { MetadataCatalogueResult } from '../../../../contracts/plugins/metadata-catalogue';
import type { CatalogueOperationControl, MetadataCatalogueManager } from '../../capabilities';
import type { LaunchBoxGame, LaunchBoxImportRepository } from '../../../contracts/persistence';
import { LaunchBoxGameParser } from './launchbox-game-parser';
import { launchBoxIdentity } from '../../identities';

export const LAUNCHBOX_ARCHIVE_URL = 'https://gamesdb.launchbox-app.com/Metadata.zip';
export const MAX_LAUNCHBOX_ARCHIVE_BYTES = 512 * 1024 * 1024;
export const MAX_LAUNCHBOX_XML_BYTES = 750 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const METADATA_FILENAME = 'Metadata.xml';

/** Owns catalogue download, staging, publication and rollback. */
export class LaunchBoxCatalogue implements MetadataCatalogueManager {
  public readonly id = launchBoxIdentity.id;
  public readonly name = launchBoxIdentity.name;
  public readonly fileFormat = { name: 'LaunchBox Metadata XML', extensions: ['xml'] };

  constructor(
    private readonly repository: LaunchBoxImportRepository,
    private readonly archive: ArchiveReader,
    private readonly http: HttpClient
  ) {}

  public async importFile(
    file: string,
    control: CatalogueOperationControl
  ): Promise<MetadataCatalogueResult> {
    throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
    const reportProgress = (processed: number) =>
      control.reportProgress({ phase: 'import', processed, total: null, unit: 'records' });
    this.repository.beginLaunchBoxImport();
    try {
      const count = await this.stageRecords(
        this.readRecords(file, control.signal),
        control.signal,
        reportProgress
      );
      if (!count) {
        throw new Error('No LaunchBox games found. Select the extracted Metadata.xml, not the archive.');
      }
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
      reportProgress(count);
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
      return { count: this.repository.finishLaunchBoxImport() };
    } catch (error) {
      this.repository.abortLaunchBoxImport();
      throw error;
    }
  }

  public async download(control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    throwIfCancelled(control.signal, 'LaunchBox update cancelled.');
    return withTemporaryDirectory('retrohandler-launchbox-', async (folder) => {
      const archiveFile = path.join(folder, path.posix.basename(new URL(LAUNCHBOX_ARCHIVE_URL).pathname));
      const xml = path.join(folder, METADATA_FILENAME);
      await this.downloadArchive(archiveFile, control);
      await this.extractArchive(archiveFile, xml, control);
      return this.importFile(xml, control);
    });
  }

  private async *readRecords(file: string, signal: AbortSignal): AsyncGenerator<LaunchBoxGame> {
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX_LAUNCHBOX_XML_BYTES) {
      throw new Error('LaunchBox XML is too large or unavailable.');
    }
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
    const records = new LaunchBoxGameParser();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const stream = createReadStream(file, { highWaterMark: 64 * 1024, signal });
    // Also bound the raw stream in case the input file grows after stat().
    let totalBytes = 0;
    for await (const chunk of stream) {
      throwIfCancelled(signal, 'LaunchBox import cancelled.');
      totalBytes += chunk.length;
      if (totalBytes > MAX_LAUNCHBOX_XML_BYTES) {
        throw new Error('LaunchBox XML is too large or unavailable.');
      }
      yield* records.write(decoder.decode(chunk, { stream: true }));
    }
    yield* records.write(decoder.decode());
    records.finish();
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
  }

  private async stageRecords(
    records: AsyncIterable<LaunchBoxGame>,
    signal: AbortSignal,
    reportProgress: (processed: number) => void
  ): Promise<number> {
    let count = 0;
    for await (const game of records) {
      throwIfCancelled(signal, 'LaunchBox import cancelled.');
      this.repository.addLaunchBoxGame(game);
      count++;
      if (count % 500 === 0) {
        reportProgress(count);
      }
    }
    return count;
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
