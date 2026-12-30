import type { DesktopApi } from '../../contracts/desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createMetadataProviderApi(
  client: IpcClient
): Pick<
  DesktopApi,
  | 'listMetadataProviders'
  | 'searchMetadata'
  | 'cancelMetadataSearch'
  | 'onMetadataSearchProgress'
  | 'listMetadataCatalogueProviders'
  | 'getMetadataCatalogueStatus'
  | 'clearMetadataCatalogue'
  | 'refreshMetadataCatalogue'
  | 'cancelMetadataCatalogueUpdate'
  | 'onMetadataCatalogueProgress'
> {
  return {
    listMetadataProviders: () => client.invoke('listMetadataProviders'),
    searchMetadata: (providerId, query, system, jobId) =>
      client.invoke('searchMetadata', providerId, query, system, jobId),
    cancelMetadataSearch: (jobId) => client.invoke('cancelMetadataSearch', jobId),
    onMetadataSearchProgress: (listener) => client.subscribe('onMetadataSearchProgress', listener),
    listMetadataCatalogueProviders: () => client.invoke('listMetadataCatalogueProviders'),
    getMetadataCatalogueStatus: (providerId) => client.invoke('getMetadataCatalogueStatus', providerId),
    clearMetadataCatalogue: (providerId) => client.invoke('clearMetadataCatalogue', providerId),
    refreshMetadataCatalogue: (providerId, jobId) =>
      client.invoke('refreshMetadataCatalogue', providerId, jobId),
    cancelMetadataCatalogueUpdate: (jobId) => client.invoke('cancelMetadataCatalogueUpdate', jobId),
    onMetadataCatalogueProgress: (listener) => client.subscribe('onMetadataCatalogueProgress', listener)
  };
}
