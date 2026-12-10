import path from 'node:path';
import { withTemporaryDirectory } from '../../../components/filesystem/temporary-directory';
import { throwIfCancelled } from '../../../utils/cancellation';
import type {
  MetadataCatalogueResult,
  MetadataCatalogueStatus
} from '../../../../contracts/plugins/metadata-catalogue';
import type {
  MetadataCandidate,
  MetadataSearch,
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

/** Retrieves metadata and refreshes the published LaunchBox catalogue. */
export class LaunchBox implements MetadataProvider, MetadataCatalogueManager {
  public readonly id = launchBoxConfiguration.id;
  public readonly name = launchBoxConfiguration.name;

  private readonly database: LaunchBoxDatabase;
  private readonly downloader: LaunchBoxDownloader;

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

  /** Call only at startup while the application exclusively owns the storage directory. */
  public recoverAbandonedFiles(): void {
    this.database.recoverAbandonedFiles();
  }

  public search(request: MetadataSearch): MetadataCandidate[] {
    return this.database.search(request.query, request.system).map((candidate) => ({
      ...candidate,
      id: String(candidate.id)
    }));
  }

  public getCandidate(id: string): ProviderMetadata | null {
    const numericId = Number(id);
    if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(numericId)) {
      return null;
    }
    const game = this.database.getGame(numericId);
    if (!game) {
      return null;
    }
    return {
      title: game.title,
      description: game.description,
      released: game.released,
      developer: game.developer,
      publisher: game.publisher,
      genre: game.genre,
      providerSlug: null
    };
  }

  public status(): MetadataCatalogueStatus {
    return this.database.status();
  }

  public async refresh(control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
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
      return {
        count: await this.database.write(LaunchBoxParser.read(xml, control.signal), control, result.validator)
      };
    });
  }
}
