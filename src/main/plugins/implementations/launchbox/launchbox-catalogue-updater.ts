import { stat } from 'node:fs/promises';
import path from 'node:path';
import {
  ArchiveSource,
  extractArchiveEntry,
  selectEntryByBasename,
  type ArchiveReader
} from '../../../components/archives';
import { ExclusiveOperation } from '../../../components/concurrency/exclusive-operation';
import { withTemporaryDirectory } from '../../../components/filesystem/temporary-directory';
import { HttpClient } from '../../../components/http/http-client';
import { ResponseBodyError } from '../../../components/http/response-body-error';
import { throwIfCancelled } from '../../../utils/cancellation';
import type { MetadataCatalogueResult } from '../../../../contracts/plugins/metadata-catalogue';
import type { CatalogueOperationControl, MetadataCatalogueProvider } from '../../capabilities';
import { LaunchBoxCatalogueImporter } from './launchbox-catalogue-importer';

export const LAUNCHBOX_ARCHIVE_URL = 'https://gamesdb.launchbox-app.com/Metadata.zip';
export const MAX_LAUNCHBOX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const METADATA_FILENAME = 'Metadata.xml';

/** One shared updater owns the exclusive catalogue update lifecycle. */
export class LaunchBoxCatalogueUpdater implements MetadataCatalogueProvider {
  public readonly id = 'launchbox';
  public readonly name = 'LaunchBox';
  public readonly fileFormat = { name: 'LaunchBox Metadata XML', extensions: ['xml'] };

  private readonly catalogueUpdate = new ExclusiveOperation('A LaunchBox import is already running.');

  constructor(
    private readonly importer: LaunchBoxCatalogueImporter,
    private readonly archive: ArchiveReader,
    private readonly http = new HttpClient()
  ) {}

  public importFile(file: string, control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    return this.catalogueUpdate.run(async () => ({ count: await this.importCatalogue(file, control) }));
  }

  public download(control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    return this.catalogueUpdate.run(async () => ({ count: await this.downloadAndImport(control) }));
  }

  private importCatalogue(file: string, control: CatalogueOperationControl): Promise<number> {
    throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
    return this.importer.importFile(file, {
      signal: control.signal,
      onProgress: (processed) =>
        control.reportProgress({ phase: 'import', processed, total: null, unit: 'records' })
    });
  }

  private async downloadAndImport(options: CatalogueOperationControl): Promise<number> {
    throwIfCancelled(options.signal, 'LaunchBox update cancelled.');
    return withTemporaryDirectory('retrohandler-launchbox-', async (folder) => {
      const archiveFile = path.join(folder, path.posix.basename(new URL(LAUNCHBOX_ARCHIVE_URL).pathname));
      const xml = path.join(folder, METADATA_FILENAME);
      await this.downloadArchive(archiveFile, options);
      await this.extractArchive(archiveFile, xml, options);
      throwIfCancelled(options.signal, 'LaunchBox update cancelled.');
      return await this.importCatalogue(xml, options);
    });
  }

  private async downloadArchive(destination: string, options: CatalogueOperationControl): Promise<void> {
    const response = await this.requestArchive(options.signal);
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

  private requestArchive(signal?: AbortSignal): Promise<Response> {
    return this.http.getWithRedirects(LAUNCHBOX_ARCHIVE_URL, {
      signal,
      maxRedirects: MAX_REDIRECTS,
      assertUrl: (url) => this.assertOfficialUrl(url)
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
