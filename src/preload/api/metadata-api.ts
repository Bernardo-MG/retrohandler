import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type MetadataApi = Pick<
  DesktopApi,
  | 'listMetadataProviders'
  | 'listArtworkProviders'
  | 'searchMetadata'
  | 'applyMetadataCandidate'
  | 'findArtwork'
  | 'searchCovers'
  | 'metadataSave'
  | 'listMetadataCatalogueProviders'
  | 'downloadMetadataCatalogue'
  | 'importMetadataCatalogue'
  | 'cancelMetadataCatalogueUpdate'
  | 'onMetadataCatalogueProgress'
>;

export function createMetadataApi(client: IpcClient): MetadataApi {
  return {
    listMetadataProviders: () => client.invoke('listMetadataProviders'),
    listArtworkProviders: () => client.invoke('listArtworkProviders'),
    searchMetadata: (providerId, query, system) => client.invoke('searchMetadata', providerId, query, system),
    applyMetadataCandidate: (providerId, target, id) =>
      client.invoke('applyMetadataCandidate', providerId, target, id),
    findArtwork: (providerId, system, names) => client.invoke('findArtwork', providerId, system, names),
    searchCovers: (providerId, system, query, region) =>
      client.invoke('searchCovers', providerId, system, query, region),
    metadataSave: (target, data) => client.invoke('metadataSave', target, data),
    listMetadataCatalogueProviders: () => client.invoke('listMetadataCatalogueProviders'),
    downloadMetadataCatalogue: (providerId, jobId) =>
      client.invoke('downloadMetadataCatalogue', providerId, jobId),
    importMetadataCatalogue: (providerId, jobId) =>
      client.invoke('importMetadataCatalogue', providerId, jobId),
    cancelMetadataCatalogueUpdate: (jobId) => client.invoke('cancelMetadataCatalogueUpdate', jobId),
    onMetadataCatalogueProgress: (listener) => client.subscribe('onMetadataCatalogueProgress', listener)
  };
}
