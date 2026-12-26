import type { LibrarySort } from '../library/library';
import type { IdentificationStatus } from '../identification';
import type { ExportOptions } from '../plugins/export';

export interface MetadataPreferences {
  startWith: string;
  artwork: string;
}

export type ExportPreferences = Pick<ExportOptions, 'destination' | 'includeArtwork' | 'overrides'> & {
  exporterId?: string;
};

/** Preferences are stored independently of library data. */
export interface LibraryPreferences {
  search: string;
  systemId: string | null;
  sort: LibrarySort;
  descending: boolean;
  identification: IdentificationStatus | null;
  view: 'list' | 'grid';
}
export interface AppearancePreferences {
  theme: 'dark' | 'light' | 'system';
}
export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface WindowPreferences {
  bounds: WindowBounds | null;
  maximized: boolean;
}
export interface AppSettings {
  version: 1;
  library: LibraryPreferences;
  export: ExportPreferences;
  metadata: MetadataPreferences;
  appearance: AppearancePreferences;
  window: WindowPreferences;
}
export type SettingsPatch = Partial<Pick<AppSettings, 'library' | 'export' | 'metadata' | 'appearance'>>;
export interface SettingsSnapshot {
  settings: AppSettings;
  warning: string | null;
}
