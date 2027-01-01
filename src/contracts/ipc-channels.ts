import type { DesktopApi } from './desktop-api';

/** IPC names are a shared transport contract; the renderer never receives this object. */
export const channels = {
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  getStorageInfo: 'settings:storage',
  openStorageFolder: 'settings:open-storage',
  cleanupArtworkCache: 'settings:cleanup-artwork',

  getSystemConfiguration: 'systems:get',
  saveSystemConfiguration: 'systems:save',
  resetSystemConfiguration: 'systems:reset',

  listPlugins: 'plugins:list',
  listPluginConfigurations: 'plugins:list-configurations',
  listExporters: 'plugins:list-exporters',
  listMetadataProviders: 'plugins:list-metadata-providers',
  getPluginConfiguration: 'plugins:get-configuration',
  savePluginConfiguration: 'plugins:save-configuration',
  resetPluginConfiguration: 'plugins:reset-configuration',

  searchMetadata: 'metadata:search',
  cancelMetadataSearch: 'metadata:search-cancel',
  onMetadataSearchProgress: 'metadata:search-progress',
  clearMetadataCatalogue: 'metadata:catalogue-clear',

  chooseExportFolder: 'export:choose',
  prepareExport: 'export:prepare',
  runExport: 'export:run',
  discardExport: 'export:discard',

  queryLibrary: 'library:query',
  cancelLibraryQuery: 'library:query-cancel',
  onLibraryQueryProgress: 'library:query-progress',
  getLibraryStatistics: 'library:statistics',
  getRomEntryPoints: 'rom:entry-points',
  getRomDisks: 'rom:disks',
  chooseRomLaunchPaths: 'rom:launch-paths-choose',
  updateRomLaunchPaths: 'rom:launch-paths-update',
  chooseRomFolder: 'rom:choose-folder',
  scanRoms: 'rom:scan',
  cancelRomScan: 'rom:scan-cancel',
  onRomScanProgress: 'rom:scan-progress',
  removeRoms: 'rom:remove',
  assignRomSystem: 'rom:system-assign',
  listGameGroups: 'game:list',
  createGameGroup: 'game:create',
  renameGameGroup: 'game:rename',
  setGameGroup: 'game:assign',
  removeGameGroup: 'game:remove',
  listDatCatalogues: 'dat:list',
  queryDatGames: 'dat:query-games',
  getDatCoverage: 'dat:get-coverage',
  getDatGame: 'dat:get-game',
  chooseDatFile: 'dat:choose-file',
  importDatCatalogue: 'dat:import',
  assignDatSystem: 'dat:assign-system',
  renameDatCatalogue: 'dat:rename',
  removeDatCatalogue: 'dat:remove',
  validateCartridge: 'validation:cartridge',
  validateDatCatalogue: 'validation:catalogue',
  cancelDatMatching: 'validation:catalogue-cancel',
  onDatMatchingProgress: 'validation:catalogue-progress',
  getRomValidationSummary: 'validation:summary',
  getRomMetadata: 'rom-metadata:get',
  getReferenceCatalogues: 'rom-metadata:references',
  updateRomMetadata: 'rom-metadata:update',
  previewRomMetadata: 'rom-metadata:preview',
  applyRomMetadata: 'rom-metadata:apply',
  listRomArtworks: 'rom-artwork:list',
  listArtworkProviders: 'plugins:list-artwork-providers',
  searchRomArtwork: 'rom-artwork:search',
  assignRomArtwork: 'rom-artwork:assign',
  removeRomArtwork: 'rom-artwork:remove',
  enrichRomMetadata: 'rom-metadata:enrich',
  cancelRomEnrichment: 'rom-metadata:enrich-cancel',
  onRomEnrichmentProgress: 'rom-metadata:enrich-progress'
} as const satisfies Record<keyof DesktopApi, string>;

export type ProgressMethod =
  | 'onMetadataSearchProgress'
  | 'onLibraryQueryProgress'
  | 'onRomScanProgress'
  | 'onDatMatchingProgress'
  | 'onRomEnrichmentProgress';
export type RequestMethod = Exclude<keyof typeof channels, ProgressMethod>;
