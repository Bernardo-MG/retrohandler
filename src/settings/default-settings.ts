import type { AppSettings } from '../shared';
import { defaultPluginSelections } from '../main/plugins/defaults';

export function defaultSettings(): AppSettings {
  return {
    version: 1,
    library: {
      selected: null,
      search: '',
      systemId: null,
      sort: 'name',
      descending: false,
      identification: null,
      view: 'list'
    },
    export: {
      destination: '',
      includeArtwork: true,
      overrides: {},
      exporterId: defaultPluginSelections.exporterId
    },
    metadata: { startWith: 'manual', artwork: defaultPluginSelections.artworkProviderId },
    appearance: { theme: 'dark' },
    window: { bounds: null, maximized: false }
  };
}
