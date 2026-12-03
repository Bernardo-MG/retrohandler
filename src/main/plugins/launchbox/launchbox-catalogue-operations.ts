import type { MetadataCatalogueResult } from '../../../contracts/plugins/metadata-catalogue';
import type { CatalogueOperationControl, MetadataCatalogueProvider } from '../../metadata';
import type { LaunchBoxCatalogueUpdater, LaunchBoxUpdate } from './launchbox-catalogue-updater';

export class LaunchBoxCatalogueOperations implements MetadataCatalogueProvider {
  public readonly fileFormat = { name: 'LaunchBox Metadata XML', extensions: ['xml'] };

  constructor(
    public readonly id: string,
    public readonly name: string,
    private readonly updater: Pick<LaunchBoxCatalogueUpdater, 'download' | 'importFile'>
  ) {}

  public async download({ signal, reportProgress }: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    const count = await this.updater.download({
      signal,
      onProgress: (progress) => reportProgress(this.formatProgress(progress))
    });
    return { message: `${count.toLocaleString()} LaunchBox games downloaded and imported.` };
  }

  public async importFile(
    file: string,
    { signal, reportProgress }: CatalogueOperationControl
  ): Promise<MetadataCatalogueResult> {
    const count = await this.updater.importFile(file, {
      signal,
      onProgress: (processed) =>
        reportProgress(this.formatProgress({ phase: 'import', processed, total: null }))
    });
    return { message: `${count.toLocaleString()} LaunchBox games imported.` };
  }

  private formatProgress(progress: LaunchBoxUpdate): string {
    if (progress.phase === 'import') {
      return `Importing ${progress.processed.toLocaleString()} games…`;
    }
    const phase = progress.phase === 'download' ? 'Downloading' : 'Extracting';
    const size = (progress.processed / 1048576).toFixed(1);
    const total = progress.total ? ` / ${(progress.total / 1048576).toFixed(1)} MiB` : '';
    return `${phase} ${size} MiB${total}`;
  }
}
