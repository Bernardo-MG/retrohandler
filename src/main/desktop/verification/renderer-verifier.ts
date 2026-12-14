import { BrowserWindow } from 'electron';
import { secureWebPreferences } from '../window/window-security';
import { loadPackagedRenderer } from '../window/renderer-loader';

/** Verify the packaged preload and renderer without opening a normal window. */
export async function verifyPackagedRenderer(): Promise<void> {
  const win = new BrowserWindow({
    show: false,
    webPreferences: secureWebPreferences()
  });
  try {
    await loadPackagedRenderer(win);
    const ready = await win.webContents.executeJavaScript(`new Promise(resolve => {
      let attempts = 0;
      const timer = setInterval(() => {
        if (typeof window.retrohandler?.listRomSources === 'function' && document.getElementById('root')?.firstElementChild) {
          clearInterval(timer); resolve(true);
        } else if (++attempts >= 100) { clearInterval(timer); resolve(false); }
      }, 100);
    })`);
    if (!ready) {
      throw new Error('Packaged renderer or preload did not initialize.');
    }
    const capabilitiesAvailable = await win.webContents.executeJavaScript(`Promise.all([
      window.retrohandler.listRomSources(),
      window.retrohandler.listSystems(),
      window.retrohandler.listMetadataProviders(),
      window.retrohandler.listArtworkProviders(),
      window.retrohandler.listMetadataCatalogueProviders(),
      window.retrohandler.listPluginConfigurations(),
      window.retrohandler.listExporters()
    ]).then(results => results.every(Array.isArray))`);
    if (!capabilitiesAvailable) {
      throw new Error('Packaged desktop capability discovery returned invalid data.');
    }
  } finally {
    win.destroy();
  }
}
