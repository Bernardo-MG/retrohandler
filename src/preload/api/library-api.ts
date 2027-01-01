import type { LibraryApi } from '../../contracts/desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createLibraryApi(client: IpcClient): LibraryApi {
  return {
    queryLibrary: (query, jobId) => client.invoke('queryLibrary', query, jobId),
    cancelLibraryQuery: (jobId) => client.invoke('cancelLibraryQuery', jobId),
    onLibraryQueryProgress: (listener) => client.subscribe('onLibraryQueryProgress', listener),
    getLibraryStatistics: () => client.invoke('getLibraryStatistics'),
    getRomEntryPoints: (romId) => client.invoke('getRomEntryPoints', romId),
    getRomDisks: (romId) => client.invoke('getRomDisks', romId),
    chooseRomLaunchPaths: (romId) => client.invoke('chooseRomLaunchPaths', romId),
    updateRomLaunchPaths: (romId, entries, disks) =>
      client.invoke('updateRomLaunchPaths', romId, entries, disks),
    chooseRomFolder: () => client.invoke('chooseRomFolder'),
    scanRoms: (folder, systemId, jobId) => client.invoke('scanRoms', folder, systemId, jobId),
    cancelRomScan: (jobId) => client.invoke('cancelRomScan', jobId),
    onRomScanProgress: (listener) => client.subscribe('onRomScanProgress', listener),
    removeRoms: (romIds) => client.invoke('removeRoms', romIds),
    assignRomSystem: (systemId, romIds) => client.invoke('assignRomSystem', systemId, romIds),
    listGameGroups: () => client.invoke('listGameGroups'),
    createGameGroup: (title, romIds) => client.invoke('createGameGroup', title, romIds),
    renameGameGroup: (id, title) => client.invoke('renameGameGroup', id, title),
    setGameGroup: (id, romIds) => client.invoke('setGameGroup', id, romIds),
    removeGameGroup: (id) => client.invoke('removeGameGroup', id),
    queryDatGames: (query) => client.invoke('queryDatGames', query),
    getDatCoverage: (id) => client.invoke('getDatCoverage', id),
    getDatGame: (id) => client.invoke('getDatGame', id),
    listDatCatalogues: () => client.invoke('listDatCatalogues'),
    chooseDatFile: () => client.invoke('chooseDatFile'),
    importDatCatalogue: (filename, systemId, replaceExisting) =>
      client.invoke('importDatCatalogue', filename, systemId, replaceExisting),
    assignDatSystem: (id, systemId) => client.invoke('assignDatSystem', id, systemId),
    renameDatCatalogue: (id, name) => client.invoke('renameDatCatalogue', id, name),
    removeDatCatalogue: (id) => client.invoke('removeDatCatalogue', id),
    validateDatCatalogue: (datId, jobId) => client.invoke('validateDatCatalogue', datId, jobId),
    cancelDatMatching: (jobId) => client.invoke('cancelDatMatching', jobId),
    onDatMatchingProgress: (listener) => client.subscribe('onDatMatchingProgress', listener),
    validateCartridge: (romId, datId) => client.invoke('validateCartridge', romId, datId),
    getRomValidationSummary: (romId) => client.invoke('getRomValidationSummary', romId),
    getRomMetadata: (romId) => client.invoke('getRomMetadata', romId),
    getReferenceCatalogues: () => client.invoke('getReferenceCatalogues'),
    updateRomMetadata: (romId, patch) => client.invoke('updateRomMetadata', romId, patch),
    previewRomMetadata: (providerId, romId, candidateId) =>
      client.invoke('previewRomMetadata', providerId, romId, candidateId),
    applyRomMetadata: (providerId, romId, candidateId, fields) =>
      client.invoke('applyRomMetadata', providerId, romId, candidateId, fields),
    listRomArtworks: (romId) => client.invoke('listRomArtworks', romId),
    listArtworkProviders: () => client.invoke('listArtworkProviders'),
    searchRomArtwork: (providerId, query) => client.invoke('searchRomArtwork', providerId, query),
    assignRomArtwork: (romId, type, filename) => client.invoke('assignRomArtwork', romId, type, filename),
    removeRomArtwork: (romId, type) => client.invoke('removeRomArtwork', romId, type),
    enrichRomMetadata: (request, jobId) => client.invoke('enrichRomMetadata', request, jobId),
    cancelRomEnrichment: (jobId) => client.invoke('cancelRomEnrichment', jobId),
    onRomEnrichmentProgress: (listener) => client.subscribe('onRomEnrichmentProgress', listener)
  };
}
