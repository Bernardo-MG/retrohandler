import type { DesktopTransportApi } from './desktop-api';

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
  discardExport: 'export:discard',

  queryCollection: 'collection:query',
  cancelCollectionQuery: 'collection:query-cancel',
  getCollectionStatistics: 'collection:statistics',
  getCollectionFiles: 'collection:files',
  chooseCollectionFolder: 'collection:choose-folder',
  scanCollection: 'collection:scan',
  cancelCollectionScan: 'collection:scan-cancel',
  onCollectionScanProgress: 'collection:scan-progress',
  relocateCollectionRom: 'collection:relocate',
  removeCollectionRoms: 'collection:remove-roms',
  setCollectionSystem: 'collection:system-assign',
  listGameGroups: 'collection:groups',
  createGameGroup: 'collection:group-create',
  renameGameGroup: 'collection:group-rename',
  setGameGroup: 'collection:group-assign',
  removeGameGroup: 'collection:group-remove',
  listCollectionDats: 'collection:dats',
  importCollectionDat: 'collection:dat-import',
  removeCollectionDat: 'collection:dat-remove',
  inspectCollectionRom: 'collection:inspect-rom',
  inspectCollectionSystem: 'collection:inspect-system',
  cancelCollectionInspection: 'collection:inspect-cancel',
  onCollectionInspectionProgress: 'collection:inspect-progress',
  getCollectionIdentification: 'collection:identification',
  compareCollectionRom: 'collection:compare',
  getCollectionMetadata: 'collection:metadata',
  getReferenceCatalogues: 'collection:references',
  updateCollectionMetadata: 'collection:metadata-update',
  applyCollectionMetadata: 'collection:metadata-apply',
  listCollectionArtworks: 'collection:artworks',
  listCollectionArtworkProviders: 'collection:artwork-providers',
  findCollectionArtwork: 'collection:artwork-find',
  searchCollectionArtwork: 'collection:artwork-search',
  assignCollectionArtwork: 'collection:artwork-assign',
  removeCollectionArtwork: 'collection:artwork-remove',
  enrichCollectionMetadata: 'collection:enrich',
  cancelCollectionEnrichment: 'collection:enrich-cancel',
  onCollectionEnrichmentProgress: 'collection:enrich-progress'
} as const satisfies Record<keyof DesktopTransportApi, string>;

export type ProgressMethod =
  | 'onEnrichmentProgress'
  | 'onMetadataCatalogueProgress'
  | 'onIdentificationProgress'
  | 'onScanProgress'
  | 'onCollectionScanProgress'
  | 'onCollectionInspectionProgress'
  | 'onCollectionEnrichmentProgress';
export type RequestMethod = Exclude<keyof DesktopTransportApi, ProgressMethod>;
