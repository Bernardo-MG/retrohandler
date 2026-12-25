import { app, BrowserWindow, nativeTheme, dialog } from 'electron';
import { ARTWORK_PROTOCOL_OPTIONS, createDesktop } from './composition';
import { WindowManager } from './window/window-manager';
import { preparePackageSmoke } from './verification/package-smoke';
import { registerImageScheme } from './protocols/image-protocol';

async function startDesktop(): Promise<void> {
  const core = await createDesktop(app.getPath('userData'));
  let stopping = false;
  let stopped = false;
  async function stop(): Promise<void> {
    stopping = true;
    await core.close();
    stopped = true;
  }
  try {
    nativeTheme.themeSource = core.settings.snapshot().settings.appearance.theme;
    const windows = new WindowManager(core.settings);
    app.on('before-quit', (event) => {
      if (!stopped) {
        event.preventDefault();
        if (!stopping) {
          void stop()
            .then(() => app.quit())
            .catch(failStartup);
        }
      }
    });
    await windows.open();
    app.on('activate', () => {
      if (!stopping) {
        void windows
          .openIfAbsent()
          .catch(async (error: unknown) => {
            try {
              await stop();
            } finally {
              failStartup(error);
            }
          })
          .catch(failStartup);
      }
    });
  } catch (error) {
    await stop();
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
    void preparePackageSmoke();
  } else if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', focusExistingWindow);
    app.on('window-all-closed', quitAfterLastWindow);
    app.whenReady().then(startDesktop).catch(failStartup);
  }
}
