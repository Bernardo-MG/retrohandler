import { BrowserWindow, dialog, nativeTheme, screen, type IpcMain } from 'electron';
import { channels } from '../../contracts/ipc-channels';
import type { CacheCleanupReceipt } from '../../contracts/storage';
import type { StorageService } from '../services/storage-service';
import { SettingsStore } from './settings-store';
import { restoreWindowBounds } from './window-bounds';

export function registerSettingsIpc(
  store: SettingsStore,
  storage: StorageService,
  ipcMain: Pick<IpcMain, 'handle'>
): void {
  ipcMain.handle(channels.getSettings, () => store.snapshot());
  ipcMain.handle(channels.saveSettings, (_event, raw: unknown) => {
    const settings = store.update(raw);
    nativeTheme.themeSource = settings.appearance.theme;
    return settings;
  });
  ipcMain.handle(channels.resetSettings, (event) => {
    const settings = store.reset();
    nativeTheme.themeSource = settings.appearance.theme;
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window && !window.isDestroyed()) {
      if (window.isMaximized()) {
        window.unmaximize();
      }
      window.setBounds(
        restoreWindowBounds(
          null,
          screen.getAllDisplays().map((display) => display.workArea),
          screen.getPrimaryDisplay().workArea
        )
      );
    }
    return settings;
  });
  ipcMain.handle(channels.getStorageInfo, () => storage.inspect());
  let cleaning = false;
  ipcMain.handle(channels.cleanupArtworkCache, async (): Promise<CacheCleanupReceipt> => {
    if (cleaning) {
      throw new Error('Artwork cleanup is already running.');
    }
    cleaning = true;
    try {
      return await storage.cleanup(async (info) => {
        const confirmation = await dialog.showMessageBox({
          type: 'warning',
          title: 'Clean artwork cache',
          message: `Remove unused artwork and abandoned downloads?`,
          detail: `${info.reclaimableFiles} files are currently eligible. Artwork referenced by the library, artwork less than seven days old, and unrelated files are retained. This does not delete ROMs, metadata, or the database.`,
          buttons: ['Cancel', 'Remove unused files'],
          defaultId: 0,
          cancelId: 0,
          noLink: true
        });
        return confirmation.response === 1;
      });
    } finally {
      cleaning = false;
    }
  });
}
