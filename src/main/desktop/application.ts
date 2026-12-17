import { app, BrowserWindow, nativeTheme, dialog } from 'electron';
import { ARTWORK_PROTOCOL_OPTIONS, createCollectionDesktop } from './composition';
import { WindowManager } from './window/window-manager';
import { preparePackageSmoke } from './verification/package-smoke';
import { registerImageScheme } from './protocols/image-protocol';

function startDesktop(): void {
  const core = createCollectionDesktop(app.getPath('userData'));
  try {
    nativeTheme.themeSource = core.settings.snapshot().settings.appearance.theme;
    const windows = new WindowManager(core.settings);
    windows.open();
    app.on('activate', () => windows.openIfAbsent());
    let stopping = false;
    let stopped = false;
    app.on('before-quit', (event) => {
      if (stopped) {
        return;
      }
      event.preventDefault();
      if (!stopping) {
        stopping = true;
        void core.ipc
          .stop()
          .then(() => {
            core.database.close();
            stopped = true;
            app.quit();
          })
          .catch(failStartup);
      }
    });
  } catch (error) {
    core.database.close();
    throw error;
  }
}

function focusExistingWindow(): void {
  const window = BrowserWindow.getAllWindows()[0];
  if (!window) {
    return;
  }
  if (window.isMinimized()) {
    window.restore();
  }
  window.focus();
}

function quitAfterLastWindow(): void {
  if (process.platform !== 'darwin') {
    app.quit();
  }
}

function failStartup(error: unknown): void {
  console.error(error);
  dialog.showErrorBox('RetroHandler startup failed', String(error));
  app.exit(1);
}

export function startApplication(): void {
  app.setName('RetroHandler');
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.retrohandler.desktop');
  }
  registerImageScheme(ARTWORK_PROTOCOL_OPTIONS.scheme);

  // A single instance owns settings, artwork cleanup and catalogue recovery.
  if (app.isPackaged && process.argv.includes('--retrohandler-package-smoke')) {
    preparePackageSmoke(failStartup);
  } else if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', focusExistingWindow);
    app.on('window-all-closed', quitAfterLastWindow);
    app.whenReady().then(startDesktop).catch(failStartup);
  }
}
