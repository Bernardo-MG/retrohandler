import { BrowserWindow, nativeTheme, screen } from 'electron';
import type { SettingsStore } from '../../settings/settings-store';
import { restoreWindowBounds } from '../../settings/window-bounds';
import { restrictNavigation, secureWebPreferences } from './window-security';
import { loadRenderer } from './renderer-loader';

/** Creates application windows and owns their preference subscriptions. */
export class WindowManager {
  constructor(private readonly settings: SettingsStore) {}

  public open(): void {
    const saved = this.settings.snapshot().settings.window;
    const bounds = restoreWindowBounds(
      saved.bounds,
      screen.getAllDisplays().map((display) => display.workArea),
      screen.getPrimaryDisplay().workArea
    );
    const win = new BrowserWindow({
      ...bounds,
      minWidth: Math.min(bounds.width, 880),
      minHeight: Math.min(bounds.height, 600),
      backgroundColor: this.backgroundColor(),
      webPreferences: secureWebPreferences()
    });
    this.bindPreferences(win, saved.maximized);
    restrictNavigation(win);
    void loadRenderer(win);
  }

  public openIfAbsent(): void {
    if (BrowserWindow.getAllWindows().length === 0) {
      this.open();
    }
  }

  private backgroundColor(): string {
    return nativeTheme.shouldUseDarkColors ? '#0d111b' : '#f4f6fa';
  }

  private bindPreferences(win: BrowserWindow, maximized: boolean): void {
    if (maximized) {
      win.maximize();
    }
    const updateBackground = () => win.setBackgroundColor(this.backgroundColor());
    nativeTheme.on('updated', updateBackground);
    win.on('close', () => {
      try {
        this.settings.saveWindow({ bounds: win.getNormalBounds(), maximized: win.isMaximized() });
      } catch (error) {
        console.error('Could not save window preferences:', error);
      }
    });
    win.once('closed', () => nativeTheme.removeListener('updated', updateBackground));
  }
}
