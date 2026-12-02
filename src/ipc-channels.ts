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
  runPluginAction: 'plugins:run-action',
  cancelPluginAction: 'plugins:cancel-action',
  onPluginActionProgress: 'plugins:action-progress',
  getPluginConfiguration: 'plugins:get-configuration',
  savePluginConfiguration: 'plugins:save-configuration',
  resetPluginConfiguration: 'plugins:reset-configuration',

  listCollections: 'library:collections',
  queryLibrary: 'library:query',
  listSystems: 'library:systems',
  renameCollection: 'library:rename',
  removeCollection: 'library:remove',
  bulkAssignSystem: 'library:bulk-system',

  chooseRomFolder: 'roms:choose-folder',
  scanIndexedFolder: 'roms:scan-indexed',
  cancelScan: 'roms:cancel',
  onScanProgress: 'roms:progress',

  searchMetadata: 'metadata:search',
  applyMetadataCandidate: 'metadata:apply',
  findArtwork: 'artwork:find',
  searchCovers: 'artwork:search-covers',
  metadataSave: 'metadata:save',

  importDat: 'dat:import',
  identifyCollection: 'identity:run',
  cancelIdentification: 'identity:cancel',
  onIdentificationProgress: 'identity:progress',

  chooseExportFolder: 'export:choose',
  previewExport: 'export:preview',
  runExport: 'export:run'
} as const satisfies Record<keyof DesktopApi, string>;

export type ProgressMethod = 'onPluginActionProgress' | 'onIdentificationProgress' | 'onScanProgress';
export type RequestMethod = Exclude<keyof DesktopApi, ProgressMethod>;
