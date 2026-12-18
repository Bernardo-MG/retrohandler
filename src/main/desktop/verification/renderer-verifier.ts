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
        const library = document.querySelector('.collection-workspace fieldset');
        const system = library?.querySelector('select');
        if (document.querySelector('.collection-workspace [role="alert"]')) {
          clearInterval(timer); resolve(false);
        } else if (typeof window.retrohandler?.getCollectionStatistics === 'function' &&
          library && !library.disabled && system?.options.length > 1) {
          clearInterval(timer); resolve(true);
        } else if (++attempts >= 100) { clearInterval(timer); resolve(false); }
      }, 100);
    })`);
    if (!ready) {
      throw new Error('Packaged renderer or preload did not initialize.');
    }
    const capabilitiesAvailable = await win.webContents.executeJavaScript(`Promise.all([
      window.retrohandler.getCollectionStatistics(),
      window.retrohandler.listGameGroups(),
      window.retrohandler.listMetadataProviders(),
      window.retrohandler.listCollectionArtworkProviders(),
      window.retrohandler.listMetadataCatalogueProviders(),
      window.retrohandler.listPluginConfigurations(),
      window.retrohandler.listExporters()
    ]).then(results => results[0]?.total?.romCount === 0 && Array.isArray(results[0]?.systems) && results.slice(1).every(Array.isArray))`);
    if (!capabilitiesAvailable) {
      throw new Error('Packaged desktop capability discovery returned invalid data.');
    }
    const emptyCollection = await win.webContents.executeJavaScript(`Promise.all([
      window.retrohandler.queryCollection({
        search: '', systemId: null, sort: 'title', descending: false, offset: 0, limit: 50
      }, crypto.randomUUID()),
      window.retrohandler.listCollectionDats(),
      window.retrohandler.getReferenceCatalogues()
    ]).then(([page, dats, references]) =>
      page?.total === 0 && Array.isArray(page.items) && page.items.length === 0 &&
      Array.isArray(dats) && dats.length === 0 &&
      ['genres', 'regions', 'languages'].every(key => Array.isArray(references?.[key]))
    )`);
    if (!emptyCollection) {
      throw new Error('Packaged collection query or reference catalogue returned invalid data.');
    }
  } finally {
    win.destroy();
  }
}
