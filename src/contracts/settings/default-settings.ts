import type { AppSettings } from './settings';

export function defaultSettings(): AppSettings {
  return {
    version: 1,
    library: {
      search: '',
      systemId: null,
      sort: 'title',
      descending: false,

      view: 'list'
    },
    export: {
      destination: '',
      includeArtwork: true,
      overrides: {},
      exporterId: 'retropie'
    },

    window: { bounds: null, maximized: false }
  };
}
