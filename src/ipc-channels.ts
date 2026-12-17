import type { CollectionDesktopApi } from './desktop-api';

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
  getPluginConfiguration: 'plugins:get-configuration',
  savePluginConfiguration: 'plugins:save-configuration',
  resetPluginConfiguration: 'plugins:reset-configuration',

  searchMetadata: 'metadata:search',
  listMetadataCatalogueProviders: 'metadata:catalogue-providers',
  getMetadataCatalogueStatus: 'metadata:catalogue-status',
  refreshMetadataCatalogue: 'metadata:catalogue-refresh',
  cancelMetadataCatalogueUpdate: 'metadata:catalogue-cancel',
  onMetadataCatalogueProgress: 'metadata:catalogue-progress',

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
} as const satisfies Record<keyof CollectionDesktopApi, string>;

export type ProgressMethod =
  | 'onMetadataCatalogueProgress'
  | 'onCollectionScanProgress'
  | 'onCollectionInspectionProgress'
  | 'onCollectionEnrichmentProgress';
export type RequestMethod = Exclude<keyof typeof channels, ProgressMethod>;
