import type { LibraryApi } from '../../contracts/desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createLibraryApi(client: IpcClient): LibraryApi {
  return {
    queryLibrary: (query, jobId) => client.invoke('queryLibrary', query, jobId),
    cancelLibraryQuery: (jobId) => client.invoke('cancelLibraryQuery', jobId),
    onLibraryQueryProgress: (listener) => client.subscribe('onLibraryQueryProgress', listener),
    getLibraryStatistics: () => client.invoke('getLibraryStatistics'),
    getRomFiles: (romId) => client.invoke('getRomFiles', romId),
    chooseRomFolder: () => client.invoke('chooseRomFolder'),
    scanRoms: (folder, systemId, jobId) => client.invoke('scanRoms', folder, systemId, jobId),
    cancelRomScan: (jobId) => client.invoke('cancelRomScan', jobId),
    onRomScanProgress: (listener) => client.subscribe('onRomScanProgress', listener),
    relocateRom: (romId, directory, entryName) => client.invoke('relocateRom', romId, directory, entryName),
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
    removeDatCatalogue: (id) => client.invoke('removeDatCatalogue', id),
    validateCartridge: (romId, datId) => client.invoke('validateCartridge', romId, datId),
    getRomValidations: (romId) => client.invoke('getRomValidations', romId),
    inspectRom: (romId, jobId) => client.invoke('inspectRom', romId, jobId),
    inspectSystem: (systemId, jobId) => client.invoke('inspectSystem', systemId, jobId),
    cancelInspection: (jobId) => client.invoke('cancelInspection', jobId),
    onInspectionProgress: (listener) => client.subscribe('onInspectionProgress', listener),
    getRomIdentification: (romId) => client.invoke('getRomIdentification', romId),
    compareRom: (romId, datGameId) => client.invoke('compareRom', romId, datGameId),
    getRomMetadata: (romId) => client.invoke('getRomMetadata', romId),
    getReferenceCatalogues: () => client.invoke('getReferenceCatalogues'),
    updateRomMetadata: (romId, patch) => client.invoke('updateRomMetadata', romId, patch),
    previewRomMetadata: (providerId, romId, candidateId) =>
      client.invoke('previewRomMetadata', providerId, romId, candidateId),
    applyRomMetadata: (providerId, romId, candidateId, fields) =>
      client.invoke('applyRomMetadata', providerId, romId, candidateId, fields),
    listRomArtworks: (romId) => client.invoke('listRomArtworks', romId),
    listArtworkProviders: () => client.invoke('listArtworkProviders'),
    findRomArtwork: (providerId, query) => client.invoke('findRomArtwork', providerId, query),
    searchRomArtwork: (providerId, query) => client.invoke('searchRomArtwork', providerId, query),
    assignRomArtwork: (romId, type, filename) => client.invoke('assignRomArtwork', romId, type, filename),
    removeRomArtwork: (romId, type) => client.invoke('removeRomArtwork', romId, type),
    enrichRomMetadata: (request, jobId) => client.invoke('enrichRomMetadata', request, jobId),
    cancelRomEnrichment: (jobId) => client.invoke('cancelRomEnrichment', jobId),
    onRomEnrichmentProgress: (listener) => client.subscribe('onRomEnrichmentProgress', listener)
  };
}
