import type { AppSettings } from '../contracts/settings';

export function defaultSettings(): AppSettings {
  return {
    version: 1,
    library: {
      search: '',
      systemId: null,
      sort: 'title',
      descending: false,
      identification: null,
      view: 'list'
    },
    export: {
      destination: '',
      includeArtwork: true,
      overrides: {},
      exporterId: 'retropie'
    },
    metadata: { startWith: 'manual', artwork: 'libretro' },
    appearance: { theme: 'dark' },
    window: { bounds: null, maximized: false }
  };
}
