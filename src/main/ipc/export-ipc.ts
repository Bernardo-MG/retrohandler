import type { Dialog, IpcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { RegistryView } from '../components/registry';
import type { Exporter } from '../plugins/capabilities';
import { parseExportOptions } from './export-validation';
import { parseRegistryId } from './validation';

export function registerExportIpc(
  exporters: RegistryView<Exporter>,
  ipcMain: Pick<IpcMain, 'handle'>,
  dialog: Pick<Dialog, 'showOpenDialog'>
): void {
  // The renderer prevents overlapping exports; IPC also protects shared destination writes.
  let exporting = false;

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

  ipcMain.handle(channels.listExporters, () => exporters.identities());
  ipcMain.handle(channels.chooseExportFolder, chooseDestination);
  ipcMain.handle(channels.runExport, async (_event, exporterId: unknown, raw: unknown) => {
    const id = parseRegistryId(exporterId);
    const options = parseExportOptions(raw);
    if (exporting) {
      throw new Error('Another configuration export is running.');
    }
    exporting = true;
    try {
      return await requireExporter(id).execute(options);
    } finally {
      exporting = false;
    }
  });
}
