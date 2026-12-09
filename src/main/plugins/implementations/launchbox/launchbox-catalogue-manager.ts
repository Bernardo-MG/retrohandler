import path from 'node:path';
import { withTemporaryDirectory } from '../../../components/filesystem/temporary-directory';
import { throwIfCancelled } from '../../../utils/cancellation';
import type { MetadataCatalogueResult } from '../../../../contracts/plugins/metadata-catalogue';
import type { CatalogueOperationControl, MetadataCatalogueManager } from '../../capabilities';
import type { LaunchBoxGame, LaunchBoxImportRepository } from './launchbox-repository';
import type { LaunchBoxDownloader } from './launchbox-downloader';
import type { LaunchBoxGameReader } from './launchbox-game-reader';
import { launchBoxIdentity } from './launchbox-identity';

/** Coordinates acquisition and import of the LaunchBox catalogue. */
export class LaunchBoxCatalogueManager implements MetadataCatalogueManager {
  public readonly id = launchBoxIdentity.id;
  public readonly name = launchBoxIdentity.name;

  constructor(
    private readonly repository: LaunchBoxImportRepository,
    private readonly downloader: LaunchBoxDownloader,
    private readonly reader: LaunchBoxGameReader
  ) {}

  public async refresh(control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    throwIfCancelled(control.signal, 'LaunchBox update cancelled.');
    return withTemporaryDirectory('retrohandler-launchbox-', async (folder) => {
      const xml = path.join(folder, 'Metadata.xml');
      await this.downloader.download(xml, control);
      return this.importFile(xml, control);
    });
  }

  private async importFile(
    file: string,
    control: CatalogueOperationControl
  ): Promise<MetadataCatalogueResult> {
    throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
    const reportProgress = (processed: number) =>
      control.reportProgress({ phase: 'import', processed, total: null, unit: 'records' });
    this.repository.beginLaunchBoxImport();
    try {
      const count = await this.stageRecords(
        this.reader.read(file, control.signal),
        control.signal,
        reportProgress
      );
      if (!count) {
        throw new Error('No LaunchBox games found.');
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
}
