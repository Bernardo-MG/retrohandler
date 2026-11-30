import type { DesktopApi } from './shared';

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

  listPlugins: 'plugins:list',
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

  importLaunchBox: 'launchbox:import',
  downloadLaunchBox: 'launchbox:download',
  cancelLaunchBoxDownload: 'launchbox:cancel',
  onLaunchBoxProgress: 'launchbox:progress',
  searchMetadata: 'metadata:search',
  applyMetadataCandidate: 'metadata:apply',
  findArtwork: 'artwork:find',
  searchCovers: 'artwork:search-covers',
  metadataSave: 'metadata:save',

  importDat: 'dat:import',
  identifyCollection: 'identity:run',
  cancelIdentification: 'identity:cancel',
  onIdentificationProgress: 'identity:progress',

  getRetroPieMappings: 'export:retropie-mappings',
  chooseExportFolder: 'export:choose',
  previewExport: 'export:preview',
  runExport: 'export:run'
} as const satisfies Record<keyof DesktopApi, string>;

export type ProgressMethod = 'onLaunchBoxProgress' | 'onIdentificationProgress' | 'onScanProgress';
export type RequestMethod = Exclude<keyof DesktopApi, ProgressMethod>;
