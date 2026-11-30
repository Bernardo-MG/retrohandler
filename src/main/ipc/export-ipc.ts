import { dialog, ipcMain } from 'electron';
import { channels } from '../../ipc-channels';
import type { ExportService } from '../export';
import { parseExportOptions, parsePreviewFingerprint } from './export-validation';
import { parseCapabilityId } from './validation';

export function registerExportIpc(
  service: Pick<ExportService, 'preview' | 'execute'>,
  getMappings: () => Readonly<Record<string, string>>
): void {
  async function chooseDestination(): Promise<string | null> {
    const chosen = await dialog.showOpenDialog({
      title: 'Choose export folder',
      properties: ['openDirectory', 'createDirectory']
    });
    return chosen.canceled ? null : (chosen.filePaths[0] ?? null);
  }

  ipcMain.handle(channels.getRetroPieMappings, () => getMappings());
  ipcMain.handle(channels.chooseExportFolder, chooseDestination);
  ipcMain.handle(channels.previewExport, (_event, exporterId: unknown, raw: unknown) =>
    service.preview(parseCapabilityId(exporterId), parseExportOptions(raw))
  );
  ipcMain.handle(channels.runExport, (_event, exporterId: unknown, raw: unknown, fingerprint: unknown) => {
    const approved = parsePreviewFingerprint(fingerprint);
    return service.execute(parseCapabilityId(exporterId), parseExportOptions(raw), approved);
  });
}
