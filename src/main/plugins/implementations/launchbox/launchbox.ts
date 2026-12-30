import path from 'node:path';
import { withTemporaryDirectory } from '../../../components/filesystem/temporary-directory';
import { throwIfCancelled } from '../../../components/cancellation';
import type {
  MetadataCatalogueResult,
  MetadataCatalogueStatus
} from '../../../../contracts/plugins/metadata-catalogue';
import type {
  MetadataCandidate,
  MetadataSearch,
  MetadataSearchProgress,
  ProviderMetadata
} from '../../../../contracts/plugins/metadata';
import { LaunchBoxDatabase } from './launchbox-database';
import { ZipArchiveReader } from '../../../components/archives';
import { HttpClient } from '../../../components/http/http-client';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import type {
  CatalogueOperationControl,
  MetadataCatalogueManager,
  MetadataProvider
} from '../../capabilities';
import { LaunchBoxDownloader, MAX_LAUNCHBOX_ARCHIVE_BYTES } from './launchbox-downloader';
import { LaunchBoxParser, MAX_LAUNCHBOX_XML_BYTES } from './launchbox-parser';
import { launchBoxConfiguration } from './launchbox-configuration';
import { launchBoxMetadata } from './launchbox-metadata';

/** Retrieves metadata and refreshes the published LaunchBox catalogue. */
export class LaunchBox implements MetadataProvider, MetadataCatalogueManager {

  private readonly database: LaunchBoxDatabase;
  private readonly downloader: LaunchBoxDownloader;

  private refreshing: Promise<MetadataCatalogueResult> | null = null;
  private nextCheck = 0;

  public readonly description = 'Game metadata from the LaunchBox catalogue.';
  public readonly id = launchBoxConfiguration.id;
  public readonly name = launchBoxConfiguration.name;

  constructor(
    filePath: string,
    http = new HttpClient(),
    systems: () => SystemCatalogue = createDefaultSystemCatalogue,
    mappings: () => Readonly<Record<string, readonly string[]>> = () => launchBoxConfiguration.defaults,
    createDatabase?: ConstructorParameters<typeof LaunchBoxDatabase>[1]
  ) {
    this.database = new LaunchBoxDatabase(filePath, createDatabase, systems, mappings);
    // Downloaded metadata must use the restricted reader without external fallback.
    this.downloader = new LaunchBoxDownloader(
      new ZipArchiveReader({
        maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
        maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
      }),
      http
    );
  }

  // Data loading

  public async prepareSearch(
    signal: AbortSignal,
    reportProgress?: (progress: MetadataSearchProgress) => void,
    backgroundSignal = signal
  ): Promise<void> {
    throwIfCancelled(signal);
    const available = this.database.getCatalogueStatus() === 'available';
    if (available && Date.now() < this.nextCheck) {
      return;
    }
    const messages = {
      download: 'Downloading metadata catalogue…',
      extract: 'Extracting metadata catalogue…',
      import: 'Importing game metadata…'
    };
    if (!available) {
      reportProgress?.({ message: messages.download, unit: 'bytes', processed: 0, total: null });
    }
    const update = this.refreshCatalogue({
      signal: available ? backgroundSignal : signal,
      reportProgress: ({ phase, processed, total, unit }) => {
        if (!available) {
          reportProgress?.({ message: messages[phase], processed, total, unit });
        }
      }
    });
    if (available) {
      void update.catch((error: unknown) => {
        if (!signal.aborted) {
          console.warn('LaunchBox catalogue refresh failed.', error);
        }
      });
      return;
    }
    await update;
    throwIfCancelled(signal);
  }

  public refreshCatalogue(control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    if (this.refreshing) {
      return this.refreshing;
    }
    this.refreshing = this.downloadCatalogue(control)
      .then((result) => {
        this.nextCheck = Date.now() + 24 * 60 * 60 * 1000;
        return result;
      })
      .catch((error: unknown) => {
        this.nextCheck = Date.now() + 15 * 60 * 1000;
        throw error;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private async downloadCatalogue(control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    throwIfCancelled(control.signal, 'LaunchBox update cancelled.');
    return withTemporaryDirectory('retrohandler-launchbox-', async (folder) => {
      const xml = path.join(folder, 'Metadata.xml');
      const previous = this.database.refreshInfo();
      let result = await this.downloader.download(xml, control, previous?.validator ?? null);
      throwIfCancelled(control.signal, 'LaunchBox update cancelled.');
      if (result.kind === 'unchanged') {
        // The local catalogue might have disappeared or changed while the request was in flight.
        const current = this.database.refreshInfo();
        if (
          current?.validator &&
          previous?.validator &&
          current.count === previous.count &&
          current.validator.url === previous.validator.url &&
          current.validator.etag === previous.validator.etag &&
          current.validator.lastModified === previous.validator.lastModified
        ) {
          return { count: current.count };
        }
        result = await this.downloader.download(xml, control);
      }
      if (result.kind !== 'downloaded') {
        throw new Error('Unexpected unchanged LaunchBox catalogue.');
      }
      const parser = new LaunchBoxParser();
      return {
        count: await this.database.write(parser.read(xml, control.signal), control, result.validator)
      };
    });
  }

  // Public methods

  public clearCatalogue(): boolean {
    if (this.refreshing) {
      throw new Error('LaunchBox catalogue update is in progress.');
    }
    const cleared = this.database.clearCatalogue();
    this.nextCheck = 0;
    return cleared;
  }

  public getCatalogueBytes(): number | null {
    return this.database.getCatalogueBytes();
  }

  public getCatalogueStatus(): MetadataCatalogueStatus {
    return this.database.getCatalogueStatus();
  }

  public getMetadata(id: string): ProviderMetadata | null {
    const numericId = Number(id);
    if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(numericId)) {
      return null;
    }
    const game = this.database.getGame(numericId);
    if (!game) {
      return null;
    }
    return launchBoxMetadata(game);
  }

  public search(request: MetadataSearch): MetadataCandidate[] {
    return this.database.search(request.query, request.system, request.exact).map((candidate) => ({
      ...candidate,
      id: String(candidate.id)
    }));
  }

}
