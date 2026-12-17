import type { CollectionDesktopApi, DesktopApi, MetadataApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createMetadataProviderApi(client: IpcClient): Pick<
  CollectionDesktopApi,
  'listMetadataProviders' | 'searchMetadata' | 'listMetadataCatalogueProviders' |
  'getMetadataCatalogueStatus' | 'refreshMetadataCatalogue' | 'cancelMetadataCatalogueUpdate' |
  'onMetadataCatalogueProgress'
> {
  return {
    listMetadataProviders: () => client.invoke('listMetadataProviders'),
    searchMetadata: (providerId, query, system) => client.invoke('searchMetadata', providerId, query, system),
    listMetadataCatalogueProviders: () => client.invoke('listMetadataCatalogueProviders'),
    getMetadataCatalogueStatus: (providerId) => client.invoke('getMetadataCatalogueStatus', providerId),
    refreshMetadataCatalogue: (providerId, jobId) =>
      client.invoke('refreshMetadataCatalogue', providerId, jobId),
    cancelMetadataCatalogueUpdate: (jobId) => client.invoke('cancelMetadataCatalogueUpdate', jobId),
    onMetadataCatalogueProgress: (listener) => client.subscribe('onMetadataCatalogueProgress', listener)
  };
}

export function createMetadataApi(
  client: IpcClient
): MetadataApi & Pick<DesktopApi, 'enrichCollection' | 'cancelEnrichment' | 'onEnrichmentProgress'> {
  return {
    enrichCollection: (request, jobId) => client.invoke('enrichCollection', request, jobId),
    cancelEnrichment: (jobId) => client.invoke('cancelEnrichment', jobId),
    onEnrichmentProgress: (listener) => client.subscribe('onEnrichmentProgress', listener),
    listArtworkProviders: () => client.invoke('listArtworkProviders'),
    applyMetadataCandidate: (providerId, target, id) =>
      client.invoke('applyMetadataCandidate', providerId, target, id),
    findArtwork: (providerId, query) => client.invoke('findArtwork', providerId, query),
    searchCovers: (providerId, system, query, region) =>
      client.invoke('searchCovers', providerId, system, query, region),
    metadataSave: (target, data) => client.invoke('metadataSave', target, data),
    ...createMetadataProviderApi(client)
  };
}
