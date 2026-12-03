import type { ExportOptions } from './plugins/export';

export interface MetadataPreferences {
  startWith: string;
  artwork: string;
}

export type ExportPreferences = Pick<ExportOptions, 'destination' | 'includeArtwork' | 'overrides'> & {
  exporterId?: string;
};
