import { metadataCatalogueActionIds } from '../../../shared';
import type { PluginAction } from '../plugin-action-service';
import type { LaunchBoxCatalogueUpdater, LaunchBoxUpdate } from './launchbox-catalogue-updater';

export function formatLaunchBoxProgress(progress: LaunchBoxUpdate): string {
  if (progress.phase === 'import') {
    return `Importing ${progress.processed.toLocaleString()} games…`;
  }
  const phase = progress.phase === 'download' ? 'Downloading' : 'Extracting';
  const size = (progress.processed / 1048576).toFixed(1);
  const total = progress.total ? ` / ${(progress.total / 1048576).toFixed(1)} MiB` : '';
  return `${phase} ${size} MiB${total}`;
}

export function createLaunchBoxActions(
  updater: Pick<LaunchBoxCatalogueUpdater, 'download' | 'importFile'>
): PluginAction[] {
  return [
    {
      id: metadataCatalogueActionIds.download,
      label: 'Download / Update LaunchBox Database',
      description: 'Download the official database and search locally without an API key.',
      async run({ signal, reportProgress }) {
        const count = await updater.download({
          signal,
          onProgress: (progress) => reportProgress(formatLaunchBoxProgress(progress))
        });
        return { message: `${count.toLocaleString()} LaunchBox games downloaded and imported.` };
      }
    },
    {
      id: metadataCatalogueActionIds.import,
      label: 'Import LaunchBox Metadata.xml… (manual)',
      description: 'Import a local, extracted metadata XML file.',
      async run({ signal, selectFile, reportProgress }) {
        const file = await selectFile({ name: 'LaunchBox Metadata XML', extensions: ['xml'] });
        if (!file) {
          return null;
        }
        const count = await updater.importFile(file, {
          signal,
          onProgress: (processed) =>
            reportProgress(formatLaunchBoxProgress({ phase: 'import', processed, total: null }))
        });
        return { message: `${count.toLocaleString()} LaunchBox games imported.` };
      }
    }
  ];
}
