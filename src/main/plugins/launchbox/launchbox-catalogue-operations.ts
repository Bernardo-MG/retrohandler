import type { PluginActionResult } from '../../../contracts/plugins/contracts';
import { metadataCatalogueActionIds } from '../../../contracts/plugins/metadata-catalogue';
import type { OperationControl, PluginAction } from '../plugin-action-service';
import type { LaunchBoxCatalogueUpdater, LaunchBoxUpdate } from './launchbox-catalogue-updater';

export class LaunchBoxCatalogueOperations {
  constructor(private readonly updater: Pick<LaunchBoxCatalogueUpdater, 'download' | 'importFile'>) {}

  public catalogueActions(): PluginAction[] {
    return [
      {
        id: metadataCatalogueActionIds.download,
        label: 'Download / Update LaunchBox Database',
        description: 'Download the official database and search locally without an API key.',
        input: 'none',
        run: (control) => this.downloadCatalogue(control)
      },
      {
        id: metadataCatalogueActionIds.import,
        label: 'Import LaunchBox Metadata.xml… (manual)',
        description: 'Import a local, extracted metadata XML file.',
        input: 'file',
        fileFormat: { name: 'LaunchBox Metadata XML', extensions: ['xml'] },
        run: (file, control) => this.importCatalogue(file, control)
      }
    ];
  }

  private async downloadCatalogue({ signal, reportProgress }: OperationControl): Promise<PluginActionResult> {
    const count = await this.updater.download({
      signal,
      onProgress: (progress) => reportProgress(this.formatProgress(progress))
    });
    return { message: `${count.toLocaleString()} LaunchBox games downloaded and imported.` };
  }

  private async importCatalogue(
    file: string,
    { signal, reportProgress }: OperationControl
  ): Promise<PluginActionResult> {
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
