import type { DesktopApi } from './desktop-api';

/** IPC names are a shared transport contract; the renderer never receives this object. */
export const channels = {
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  resetSettings: 'settings:reset',
  getStorageInfo: 'settings:storage',
  cleanupArtworkCache: 'settings:cleanup-artwork',

  getSystemConfiguration: 'systems:get',
  saveSystemConfiguration: 'systems:save',
  resetSystemConfiguration: 'systems:reset',

  listPluginConfigurations: 'plugins:list-configurations',
  listExporters: 'plugins:list-exporters',
  listMetadataProviders: 'plugins:list-metadata-providers',
  listArtworkProviders: 'plugins:list-artwork-providers',
  getPluginConfiguration: 'plugins:get-configuration',
  savePluginConfiguration: 'plugins:save-configuration',
  resetPluginConfiguration: 'plugins:reset-configuration',

  listRomSources: 'library:rom-sources',
  queryLibrary: 'library:query',
  listSystems: 'library:systems',

  removeRomSource: 'library:remove',
  bulkAssignSystem: 'library:bulk-system',

  chooseRomFolder: 'roms:choose-folder',
  scanIndexedFolder: 'roms:scan-indexed',
  cancelScan: 'roms:cancel',
  onScanProgress: 'roms:progress',

  searchMetadata: 'metadata:search',
  applyMetadataCandidate: 'metadata:apply',
  listMetadataCatalogueProviders: 'metadata:catalogue-providers',
  getMetadataCatalogueStatus: 'metadata:catalogue-status',
  refreshMetadataCatalogue: 'metadata:catalogue-refresh',
  cancelMetadataCatalogueUpdate: 'metadata:catalogue-cancel',
  onMetadataCatalogueProgress: 'metadata:catalogue-progress',
  findArtwork: 'artwork:find',
  searchCovers: 'artwork:search-covers',
  metadataSave: 'metadata:save',

  enrichCollection: 'library:enrich',
  cancelEnrichment: 'library:enrich-cancel',
  onEnrichmentProgress: 'library:enrich-progress',

  importDat: 'dat:import',
  identifySystem: 'identity:run',
  cancelIdentification: 'identity:cancel',
  onIdentificationProgress: 'identity:progress',

  chooseExportFolder: 'export:choose',
  prepareExport: 'export:prepare',
  runExport: 'export:run',
  discardExport: 'export:discard'
} as const satisfies Record<keyof DesktopApi, string>;

export type ProgressMethod =
  | 'onEnrichmentProgress'
  | 'onMetadataCatalogueProgress'
  | 'onIdentificationProgress'
  | 'onScanProgress';
export type RequestMethod = Exclude<keyof DesktopApi, ProgressMethod>;
