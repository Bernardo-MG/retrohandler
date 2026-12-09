import path from 'node:path';
import { withTemporaryDirectory } from '../../../components/filesystem/temporary-directory';
import { throwIfCancelled } from '../../../utils/cancellation';
import type {
  MetadataCatalogueResult,
  MetadataCatalogueStatus
} from '../../../../contracts/plugins/metadata-catalogue';
import type { CatalogueOperationControl, MetadataCatalogueManager } from '../../capabilities';
import type { LaunchBoxCatalogueWriter } from './launchbox-catalogue-writer';
import type { LaunchBoxDownloader } from './launchbox-downloader';
import type { LaunchBoxGameReader } from './launchbox-game-reader';
import type { LaunchBoxStorage } from './launchbox-storage';
import { launchBoxIdentity } from './launchbox-identity';

/** Coordinates acquisition and import of the LaunchBox catalogue. */
export class LaunchBoxCatalogueManager implements MetadataCatalogueManager {
  public readonly id = launchBoxIdentity.id;
  public readonly name = launchBoxIdentity.name;

  constructor(
    private readonly writer: LaunchBoxCatalogueWriter,
    private readonly downloader: LaunchBoxDownloader,
    private readonly reader: LaunchBoxGameReader,
    private readonly storage: LaunchBoxStorage
  ) {}

  public status(): MetadataCatalogueStatus {
    return this.storage.status();
  }

  public async refresh(control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    throwIfCancelled(control.signal, 'LaunchBox update cancelled.');
    return withTemporaryDirectory('retrohandler-launchbox-', async (folder) => {
      const xml = path.join(folder, 'Metadata.xml');
      const previous = this.storage.refreshInfo();
      let result = await this.downloader.download(xml, control, previous?.validator ?? null);
      throwIfCancelled(control.signal, 'LaunchBox update cancelled.');
      if (result.kind === 'unchanged') {
        // The local catalogue might have disappeared or changed while the request was in flight.
        const current = this.storage.refreshInfo();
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
        count: await this.writer.write(this.reader.read(xml, control.signal), control, result.validator)
      };
    });
  }
}
