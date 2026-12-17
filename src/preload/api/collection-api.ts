import type { CollectionApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createCollectionApi(client: IpcClient): CollectionApi {
  return {
    queryCollection: (query, jobId) => client.invoke('queryCollection', query, jobId),
    cancelCollectionQuery: (jobId) => client.invoke('cancelCollectionQuery', jobId),
    getCollectionStatistics: () => client.invoke('getCollectionStatistics'),
    getCollectionFiles: (romId) => client.invoke('getCollectionFiles', romId),
    chooseCollectionFolder: () => client.invoke('chooseCollectionFolder'),
    scanCollection: (folder, systemId, jobId) => client.invoke('scanCollection', folder, systemId, jobId),
    cancelCollectionScan: (jobId) => client.invoke('cancelCollectionScan', jobId),
    onCollectionScanProgress: (listener) => client.subscribe('onCollectionScanProgress', listener),
    relocateCollectionRom: (romId, directory, entryName) =>
      client.invoke('relocateCollectionRom', romId, directory, entryName),
    removeCollectionRoms: (romIds) => client.invoke('removeCollectionRoms', romIds),
    setCollectionSystem: (systemId, romIds) => client.invoke('setCollectionSystem', systemId, romIds),
    listGameGroups: () => client.invoke('listGameGroups'),
    createGameGroup: (title, romIds) => client.invoke('createGameGroup', title, romIds),
    renameGameGroup: (id, title) => client.invoke('renameGameGroup', id, title),
    setGameGroup: (id, romIds) => client.invoke('setGameGroup', id, romIds),
    removeGameGroup: (id) => client.invoke('removeGameGroup', id),
    listCollectionDats: () => client.invoke('listCollectionDats'),
    importCollectionDat: () => client.invoke('importCollectionDat'),
    removeCollectionDat: (id) => client.invoke('removeCollectionDat', id),
    inspectCollectionRom: (romId, jobId) => client.invoke('inspectCollectionRom', romId, jobId),
    inspectCollectionSystem: (systemId, jobId) => client.invoke('inspectCollectionSystem', systemId, jobId),
    cancelCollectionInspection: (jobId) => client.invoke('cancelCollectionInspection', jobId),
    onCollectionInspectionProgress: (listener) =>
      client.subscribe('onCollectionInspectionProgress', listener),
    getCollectionIdentification: (romId) => client.invoke('getCollectionIdentification', romId),
    compareCollectionRom: (romId, datGameId) => client.invoke('compareCollectionRom', romId, datGameId),
    getCollectionMetadata: (romId) => client.invoke('getCollectionMetadata', romId),
    getReferenceCatalogues: () => client.invoke('getReferenceCatalogues'),
    updateCollectionMetadata: (romId, patch) => client.invoke('updateCollectionMetadata', romId, patch),
    applyCollectionMetadata: (providerId, romId, candidateId, fields) =>
      client.invoke('applyCollectionMetadata', providerId, romId, candidateId, fields),
    listCollectionArtworks: (romId) => client.invoke('listCollectionArtworks', romId),
    listCollectionArtworkProviders: () => client.invoke('listCollectionArtworkProviders'),
    findCollectionArtwork: (providerId, query) => client.invoke('findCollectionArtwork', providerId, query),
    searchCollectionArtwork: (providerId, query) =>
      client.invoke('searchCollectionArtwork', providerId, query),
    assignCollectionArtwork: (romId, type, filename) =>
      client.invoke('assignCollectionArtwork', romId, type, filename),
    removeCollectionArtwork: (romId, type) => client.invoke('removeCollectionArtwork', romId, type),
    enrichCollectionMetadata: (request, jobId) => client.invoke('enrichCollectionMetadata', request, jobId),
    cancelCollectionEnrichment: (jobId) => client.invoke('cancelCollectionEnrichment', jobId),
    onCollectionEnrichmentProgress: (listener) => client.subscribe('onCollectionEnrichmentProgress', listener)
  };
}
