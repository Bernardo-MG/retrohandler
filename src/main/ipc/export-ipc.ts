import { dialog, ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { ExportService } from '../plugins/export';
import { parseExportOptions, parsePreviewFingerprint } from './export-validation';
import { parseRegistryId } from './validation';

export function registerExportIpc(service: Pick<ExportService, 'preview' | 'execute'>): void {
  async function chooseDestination(): Promise<string | null> {
    const chosen = await dialog.showOpenDialog({
      title: 'Choose export folder',
      properties: ['openDirectory', 'createDirectory']
    });
    return chosen.canceled ? null : (chosen.filePaths[0] ?? null);
  }

  ipcMain.handle(channels.chooseExportFolder, chooseDestination);
  ipcMain.handle(channels.previewExport, (_event, exporterId: unknown, raw: unknown) =>
    service.preview(parseRegistryId(exporterId), parseExportOptions(raw))
  );
  ipcMain.handle(channels.runExport, (_event, exporterId: unknown, raw: unknown, fingerprint: unknown) => {
    const approved = parsePreviewFingerprint(fingerprint);
    return service.execute(parseRegistryId(exporterId), parseExportOptions(raw), approved);
  });
}
