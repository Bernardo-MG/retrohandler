import { BrowserWindow } from 'electron';
import { secureWebPreferences } from '../window/window-security';
import { loadPackagedRenderer } from '../window/renderer-loader';

/** Verify the packaged preload and renderer without opening a normal window. */
export async function verifyPackagedRenderer(fixture: string): Promise<void> {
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
    const lifecycle = await win.webContents.executeJavaScript(`(async () => {
      const api = window.retrohandler;
      const query = () => api.queryCollection({
        search: '', systemId: null, sort: 'title', descending: false, offset: 0, limit: 50
      }, crypto.randomUUID());
      const scan = await api.scanCollection(${JSON.stringify(fixture)}, 'nes', crypto.randomUUID());
      if (scan.roms.length !== 1) return false;
      const id = scan.roms[0].id;
      const files = await api.getCollectionFiles(id);
      if (files.length !== 1 || files[0].availability !== 'available' || files[0].bytes !== 4) return false;
      const page = await query();
      if (page.total !== 1 || page.items[0]?.id !== id) return false;
      await api.updateCollectionMetadata(id, { title: 'Acceptance updated' });
      if ((await api.getCollectionMetadata(id))?.title !== 'Acceptance updated') return false;
      const group = await api.createGameGroup('Acceptance group', [id]);
      if (group.romCount !== 1 || (await query()).items[0]?.gameId !== group.id) return false;
      if (await api.removeCollectionRoms([id]) !== 1) return false;
      return (await query()).total === 0 && (await api.listGameGroups()).length === 0;
    })()`);
    if (!lifecycle) {
      throw new Error('Packaged collection lifecycle returned invalid data.');
    }
  } finally {
    win.destroy();
  }
}
