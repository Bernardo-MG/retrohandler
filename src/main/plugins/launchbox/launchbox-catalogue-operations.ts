import type { MetadataCatalogueResult } from '../../../contracts/plugins/metadata-catalogue';
import type { CatalogueOperationControl, MetadataCatalogueProvider } from '../../metadata';
import type { LaunchBoxCatalogueUpdater } from './launchbox-catalogue-updater';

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
      onProgress: (progress) =>
        reportProgress(
          progress.phase === 'import'
            ? { ...progress, phase: 'import', unit: 'records' }
            : { ...progress, phase: progress.phase, unit: 'bytes' }
        )
    });
    return { count };
  }

  public async importFile(
    file: string,
    { signal, reportProgress }: CatalogueOperationControl
  ): Promise<MetadataCatalogueResult> {
    const count = await this.updater.importFile(file, {
      signal,
      onProgress: (processed) =>
        reportProgress({ phase: 'import', processed, total: null, unit: 'records' })
    });
    return { count };
  }
}
