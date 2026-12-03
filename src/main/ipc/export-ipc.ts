import type { Dialog, IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import { ExclusiveOperation } from '../components/concurrency/exclusive-operation';
import type { RegistryView } from '../components/registry';
import type { Exporter } from '../plugins/capabilities';
import { parseExportOptions, parsePreviewFingerprint } from './export-validation';
import { parseRegistryId } from './validation';

export function registerExportIpc(
  exporters: RegistryView<Exporter>,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>
): void {
  const execution = new ExclusiveOperation('Another configuration export is running.');

  function requireExporter(id: string): Exporter {
    return exporters.require(id, `Unknown exporter: ${id}.`);
  }

  async function chooseDestination(): Promise<string | null> {
    const chosen = await dialog.showOpenDialog({
      title: 'Choose export folder',
      properties: ['openDirectory', 'createDirectory']
    });
    return chosen.canceled ? null : (chosen.filePaths[0] ?? null);
  }

  ipcMain.handle(channels.chooseExportFolder, chooseDestination);
  ipcMain.handle(channels.previewExport, (_event, exporterId: unknown, raw: unknown) => {
    const id = parseRegistryId(exporterId);
    const options = parseExportOptions(raw);
    return requireExporter(id).preview(options);
  });
  ipcMain.handle(channels.runExport, (_event, exporterId: unknown, raw: unknown, fingerprint: unknown) => {
    const approved = parsePreviewFingerprint(fingerprint);
    const id = parseRegistryId(exporterId);
    const options = parseExportOptions(raw);
    return execution.run(() => requireExporter(id).execute(options, approved));
  });
}
